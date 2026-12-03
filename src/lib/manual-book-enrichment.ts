/** Safe, additive suggestions after a manual add. Only exact verified ISBN metadata
 * may add genres automatically. Series lookups are confidence checked by
 * existing List Of Books matching logic; nothing replaces manual values. */
import { isValidISBN, normalizeISBN } from "./book-detail-metadata";
import type { CatalogBook } from "./catalog";
import { fillMissingSeriesFields, type SeriesLookup } from "./series-catalog";

const canonical = (raw: string | null | undefined) => (raw || "").toLocaleLowerCase("en-US")
  .replace(/\s*\((?:[^)]*#\d+[^)]*)\)\s*$/, "")
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");

/** Title-only suggestions are deliberately not accepted: author must match, and
 * multiple distinct catalog matches are ambiguous. Manual values always win. */
export function exactWorkMatch(book: Pick<UserBook, "title" | "author">, candidates: CatalogBook[]): CatalogBook | null {
  const title = canonical(book.title);
  const author = canonical(book.author);
  if (!title || !author || !candidates.length) return null;
  const matches = candidates.filter(candidate => canonical(candidate.title) === title &&
    canonical(candidate.author) === author && (candidate.genres?.length || 0) > 0);
  if (!matches.length) return null;
  const distinctGenres = new Set(matches.map(match => [...(match.genres ?? [])].sort().join("|")));
  return distinctGenres.size === 1 ? matches[0] : null;
}
import type { UserBook } from "./types";

export type ManualEnrichment = {
  changes: Partial<UserBook>;
  provenance: { genres?: string; series?: string };
};

export function planManualEnrichment(
  book: UserBook,
  verifiedEdition: CatalogBook | null,
  series: SeriesLookup | null,
  titleCandidates: CatalogBook[] = [],
): ManualEnrichment {
  const changes: Partial<UserBook> = {};
  const provenance: ManualEnrichment["provenance"] = {};
  const requested = normalizeISBN(book.isbn);
  if (
    isValidISBN(requested) && verifiedEdition &&
    normalizeISBN(verifiedEdition.isbn) === requested &&
    !book.genres?.length && verifiedEdition.genres?.length
  ) {
    changes.genres = [...verifiedEdition.genres];
    provenance.genres = `Verified ISBN ${requested} (${verifiedEdition.source === "googlebooks" ? "Google Books" : "Open Library"})`;
  }
  if (!requested && !book.genres?.length) {
    const exact = exactWorkMatch(book, titleCandidates);
    if (exact) {
      changes.genres = [...(exact.genres ?? [])];
      provenance.genres = `Exact title and author (${exact.source === "googlebooks" ? "Google Books" : "Open Library"}); review suggestions`;
    }
  }
  const proposed = fillMissingSeriesFields(book, series);
  if (proposed) {
    const keys = ["series_name", "series_number", "series_total", "series_total_source", "series_source_url"] as const;
    let changed = false;
    for (const key of keys) {
      const value = proposed[key];
      const saved = book[key];
      if ((saved === null || saved === undefined || saved === "") && value !== null && value !== undefined && value !== "") {
        // Assign a generated database-field value, not a fuzzy catalog replacement.
        (changes as Record<string, unknown>)[key] = value;
        changed = true;
      }
    }
    if (changed) provenance.series = "List Of Books (matched title/author; review series order)";
  }
  return { changes, provenance };
}
