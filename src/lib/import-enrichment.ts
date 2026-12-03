// Goodreads post-import metadata completion. The CSV is saved first; lookups
// then fill only missing provider-supplied metadata and can be safely retried.
import {
  enrichBookMetadata,
  genresForISBNBatch,
  googleGenresByISBN,
  setBulkCatalogPacing,
  type EnrichOptions,
} from "./catalog";
import { allowedCoverUrl } from "./cover-hosts";
import { goodreadsISBN } from "./goodreads-import";
import {
  fetchSeriesLookup,
  fillMissingSeriesFields,
  isSeriesLookupConfigured,
  seriesKey,
} from "./series-catalog";
import type { SeriesLookup } from "./series-catalog";
import { seriesMetadata } from "./series-insights";
import type { BookInput } from "./types";

export const ENRICH_FIELDS = [
  "isbn",
  "cover_url",
  "work_key",
  "edition_key",
  "description",
  "publisher",
  "binding",
  "page_count",
  "published_year",
  "edition_year",
  "original_published_year",
  "genres",
] as const;

type Fields = Record<string, unknown>;

export function applyTrustedMetadata<B extends BookInput>(before: B, after: BookInput): B {
  const result: Fields = { ...before };
  const prev = before as Fields,
    next = after as Fields;
  for (const field of ENRICH_FIELDS) {
    const current = prev[field],
      candidate = next[field];
    const empty = current == null || current === "" || (Array.isArray(current) && !current.length);
    const provided =
      candidate != null && candidate !== "" && (!Array.isArray(candidate) || candidate.length);
    if (empty && provided) result[field] = candidate;
  }
  return result as B;
}

export const metadataChanged = (before: BookInput, after: BookInput): boolean =>
  ENRICH_FIELDS.some(
    (k) =>
      JSON.stringify((before as Fields)[k] ?? null) !==
      JSON.stringify((after as Fields)[k] ?? null),
  );

export function catalogMetadataPatch(before: BookInput, after: BookInput) {
  const changes: Fields = {};
  for (const field of ENRICH_FIELDS) {
    if (JSON.stringify(before[field] ?? null) === JSON.stringify(after[field] ?? null)) continue;
    if (field === "cover_url") {
      const cover = allowedCoverUrl(after.cover_url);
      if (cover) changes.cover_url = cover;
    } else {
      changes[field] = after[field] ?? null;
    }
  }
  return changes;
}

export function needsImportEnrichment(book: BookInput): boolean {
  if (goodreadsISBN(book.isbn)) return !(Array.isArray(book.genres) && book.genres.length);
  // A work-level cover may be available even if the specific edition is unresolved.
  return (
    !book.cover_url ||
    !book.genres?.length ||
    !book.edition_key ||
    !book.edition_year ||
    !book.original_published_year
  );
}

export type EnrichmentProgress = {
  total: number;
  processed: number;
  saved: number;
  genreFilled: number;
  editionMatched: number;
  unresolved: number;
  errors: number;
  stopped: boolean;
  phase: string;
  seriesChecked: number;
  seriesFilled: number;
  seriesDeferred: number;
};

export type EnrichmentOptions<B extends BookInput> = {
  googleKey?: string;
  save?: (book: B) => Promise<unknown> | unknown;
  onProgress?: (progress: EnrichmentProgress) => void;
  shouldStop?: () => boolean;
  isbnBatchLookup?: (isbns: string[]) => Promise<Map<string, string[]>>;
  googleGenreLookup?: (isbn: string, googleKey: string) => Promise<string[]>;
  fullBookLookup?: (book: B, googleKey: string, options: EnrichOptions) => Promise<BookInput>;
  pacingMs?: number;
  seriesLookup?: (query: { series: string }) => Promise<SeriesLookup | null>;
  seriesConfigured?: () => Promise<boolean>;
  maxSeriesLookups?: number;
  seriesPacingMs?: number;
};

export async function enrichAfterGoodreadsImport<B extends BookInput>(
  books: B[],
  {
    googleKey = "",
    save,
    onProgress = () => {},
    shouldStop = () => false,
    isbnBatchLookup = genresForISBNBatch,
    googleGenreLookup = googleGenresByISBN,
    fullBookLookup = enrichBookMetadata,
    pacingMs = 1100,
    seriesLookup = fetchSeriesLookup,
    seriesConfigured = isSeriesLookupConfigured,
    maxSeriesLookups = 8,
    seriesPacingMs = 6500,
  }: EnrichmentOptions<B> = {},
): Promise<EnrichmentProgress> {
  if (typeof save !== "function") throw new Error("A save callback is required.");
  const targeted = books.filter(needsImportEnrichment);
  const result: EnrichmentProgress = {
    total: targeted.length,
    processed: 0,
    saved: 0,
    genreFilled: 0,
    editionMatched: 0,
    unresolved: 0,
    errors: 0,
    stopped: false,
    phase: "Starting",
    seriesChecked: 0,
    seriesFilled: 0,
    seriesDeferred: 0,
  };
  const send = () => onProgress({ ...result });
  send();
  const isbnBooks = targeted.filter((b) => goodreadsISBN(b.isbn));
  const otherBooks = targeted.filter((b) => !goodreadsISBN(b.isbn));
  setBulkCatalogPacing(pacingMs);
  try {
    for (let i = 0; i < isbnBooks.length && !shouldStop(); i += 20) {
      const group = isbnBooks.slice(i, i + 20);
      result.phase = "Genres for ISBN books";
      send();
      let found = new Map<string, string[]>();
      try {
        found = await isbnBatchLookup(group.map((b) => goodreadsISBN(b.isbn) as string));
      } catch {
        result.errors++;
      }
      for (const book of group) {
        if (shouldStop()) break;
        try {
          const isbn = goodreadsISBN(book.isbn) as string;
          let genres = found.get(isbn) || [];
          // Google Books is a fallback for ISBNs the batch source cannot classify;
          // never adopt a publisher, cover, ISBN, page count or edition from it.
          if (!genres.length) {
            try {
              genres = await googleGenreLookup(isbn, googleKey);
            } catch {
              // Missing Google metadata is not a reason to alter an edition.
            }
          }
          if (genres.length) {
            const updated = { ...book, genres };
            await save(updated);
            Object.assign(book, updated);
            result.saved++;
            result.genreFilled++;
          } else result.unresolved++;
        } catch {
          result.errors++;
        }
        result.processed++;
        send();
      }
    }
    for (const book of otherBooks) {
      if (shouldStop()) break;
      result.phase = "Matching books without ISBNs";
      send();
      try {
        const lookup = await fullBookLookup(book, googleKey, {
          preserveCover: true,
          forceGenres: false,
          matchEdition: true,
        });
        const updated = applyTrustedMetadata(book, lookup);
        if (metadataChanged(book, updated)) {
          await save(updated);
          if (!book.genres?.length && updated.genres?.length) result.genreFilled++;
          if (!book.edition_key && updated.edition_key) result.editionMatched++;
          Object.assign(book, updated);
          result.saved++;
        }
        if (!updated.edition_key || !updated.genres?.length || !updated.cover_url)
          result.unresolved++;
      } catch {
        result.errors++;
      }
      result.processed++;
      send();
    }
    // One lookup per distinct recognized series (not per book). Respect the
    // provider's free-plan limits and never bulk harvest its catalog.
    const groups = new Map<string, B[]>();
    for (const book of books) {
      const info = seriesMetadata(book);
      if (!info.series_name || book.series_total != null) continue;
      const key = seriesKey(info.series_name);
      if (key && !groups.has(key)) groups.set(key, []);
      if (key) groups.get(key)!.push(book);
    }
    if (groups.size && !shouldStop()) {
      const configured = await seriesConfigured().catch(() => false);
      if (configured) {
        const batch = [...groups.values()].slice(0, Math.max(0, Math.min(8, maxSeriesLookups)));
        result.seriesDeferred = Math.max(0, groups.size - batch.length);
        for (let groupIndex = 0; groupIndex < batch.length; groupIndex++) {
          const group = batch[groupIndex];
          if (shouldStop()) break;
          if (groupIndex > 0 && seriesPacingMs > 0) {
            await new Promise((resolve) => setTimeout(resolve, seriesPacingMs));
          }
          result.phase = "Checking series reading orders";
          send();
          try {
            const details = await seriesLookup({
              series: seriesMetadata(group[0]).series_name as string,
            });
            result.seriesChecked++;
            for (const book of group) {
              const updated = fillMissingSeriesFields(book, details);
              if (!updated) continue;
              await save(updated);
              Object.assign(book, updated);
              result.saved++;
              result.seriesFilled++;
            }
          } catch {
            result.errors++;
          }
          send();
        }
      } else result.seriesDeferred = groups.size;
    }
    result.stopped = Boolean(shouldStop());
    result.phase = result.stopped ? "Paused" : "Complete";
    send();
    return result;
  } finally {
    setBulkCatalogPacing(0);
  }
}
