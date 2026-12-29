"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { fetchAllRows } from "@/data/fetch-all";
import { enrichBookMetadata } from "@/lib/catalog";
import { allowedCoverUrl } from "@/lib/cover-hosts";
import { isValidISBN, normalizeISBN } from "@/lib/book-detail-metadata";
import { REVIEW_MAX } from "@/lib/book-review";
import { prepareGoodreadsImport } from "@/lib/goodreads-import";
import { ENRICH_BATCH, IMPORT_BATCH } from "@/lib/import-limits";
import {
  applyTrustedMetadata,
  ENRICH_FIELDS,
  enrichAfterGoodreadsImport,
  metadataChanged,
  needsImportEnrichment,
} from "@/lib/import-enrichment";
import type { UserBook } from "@/lib/types";
import { rateLimit } from "@/utils/api/rate-limit";
import { catalogServer } from "@/utils/catalog-server";
import { addBook, saveBook, saveNote } from "@/utils/supabase/book-writes";
import { requireUser } from "@/utils/supabase/server";
import { revalidateShelf } from "@/utils/revalidate-shelf";

const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .nullish()
  .transform((v) => v ?? null);
const text = (max: number) =>
  z
    .string()
    .max(max)
    .nullish()
    .transform((v) => (v ? v.trim() || null : null));
const year = z
  .number()
  .int()
  .min(0)
  .max(2100)
  .nullish()
  .transform((v) => v ?? null);

/**
 * One parsed Goodreads row as sent by the browser. Only columns a CSV import
 * may set; ids, owner and bookkeeping are always decided on the server.
 */
const importRow = z
  .object({
    title: z.string().trim().min(1).max(500),
    author: z.string().trim().max(300).default(""),
    isbn: z
      .string()
      .max(20)
      .nullish()
      .transform((v) => {
        const n = normalizeISBN(v ?? "");
        return n && isValidISBN(n) ? n : null;
      }),
    published_year: year,
    edition_year: year,
    original_published_year: year,
    publisher: text(300),
    binding: text(80),
    page_count: z
      .number()
      .int()
      .positive()
      .max(100_000)
      .nullish()
      .transform((v) => v ?? null),
    genres: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
    series_name: text(300),
    series_number: z
      .number()
      .min(0)
      .max(10_000)
      .nullish()
      .transform((v) => v ?? null),
    status: z.enum(["tbr", "reading", "finished", "dnf"]),
    favorite: z.boolean().default(false),
    rating: z
      .number()
      .min(0.25)
      .max(5)
      .refine((r) => Number.isInteger(r * 4))
      .nullish()
      .transform((v) => v ?? null),
    tbr_added_on: date,
    goodreads_added_on: date,
    started_on: date,
    finished_on: date,
    current_page: z.number().int().min(0).max(100_000).default(0),
    read_history: z
      .array(
        z
          .object({
            number: z.number().int().min(1).max(100),
            status: z.enum(["reading", "finished", "dnf"]),
            started_on: date,
            finished_on: date,
          })
          .strip(),
      )
      .max(100)
      .default([]),
    notes: z.string().max(20_000).default(""),
    goodreads_book_id: z
      .string()
      .regex(/^[0-9]{1,20}$/)
      .nullish()
      .transform((v) => v ?? null),
    // Longer reviews are skipped (and counted), not cut short.
    review: z
      .object({ body: z.string().trim().min(1).max(20_000), spoiler: z.boolean() })
      .nullish()
      .transform((v) => v ?? null),
    shelves: z.array(z.string().trim().min(1).max(80)).max(50).default([]),
    _grReadCount: z.number().int().min(0).max(1000).optional(),
  })
  .strip();

const IMPORT_COLUMNS = Object.keys(importRow.shape).filter(
  (k) => k !== "_grReadCount" && k !== "review" && k !== "shelves",
) as (keyof UserBook)[];

export type ImportBatchResult = {
  error?: string;
  added?: number;
  updated?: number;
  skipped?: number;
  existing?: number;
  /** Books in this batch, for the metadata step. */
  ids?: string[];
  /** Goodreads reviews saved as private reviews, and ones skipped. */
  reviews?: number;
  reviewsSkipped?: number;
  /** Shelves created, and books added to shelves. */
  shelvesCreated?: number;
  shelved?: number;
};

const shelfKey = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * Put books on the reader's shelves by name, creating any that don't exist
 * (matched ignoring case, like the shelf name rule). Books already on a shelf
 * are left as they are.
 */
async function importShelves(
  supabase: Awaited<ReturnType<typeof ownBooks>>["supabase"],
  userId: string,
  items: { bookId: string; shelves: string[] }[],
) {
  if (!items.length) return { created: 0, shelved: 0 };
  const loadShelves = async () => {
    const { data } = await supabase.from("reader_shelves").select("id,name").eq("user_id", userId);
    return new Map((data ?? []).map((s) => [shelfKey(s.name), s.id]));
  };
  let shelfId = await loadShelves();
  const wanted = new Map<string, string>();
  for (const { shelves } of items) for (const name of shelves) wanted.set(shelfKey(name), name);
  let created = 0;
  for (const [key, name] of wanted) {
    if (shelfId.has(key)) continue;
    // A duplicate-name error means it was created meanwhile (another tab); it's picked up below.
    const { error } = await supabase.from("reader_shelves").insert({ user_id: userId, name });
    if (!error) created++;
  }
  shelfId = await loadShelves();
  const links = items.flatMap(({ bookId, shelves }) =>
    shelves.flatMap((name) => {
      const id = shelfId.get(shelfKey(name));
      return id ? [{ shelf_id: id, book_id: bookId, user_id: userId }] : [];
    }),
  );
  if (!links.length) return { created, shelved: 0 };
  const { data, error } = await supabase
    .from("reader_shelf_books")
    .upsert(links, { onConflict: "shelf_id,book_id", ignoreDuplicates: true })
    .select("book_id");
  return { created, shelved: error ? 0 : (data?.length ?? 0) };
}

/**
 * Save Goodreads reviews as private reviews. A book that already has a review
 * keeps it. Earlier imports stored "My Review" as the book's note; a note that
 * is exactly the review text is cleared now that the review exists.
 */
async function importReviews(
  supabase: Awaited<ReturnType<typeof ownBooks>>["supabase"],
  userId: string,
  items: { bookId: string; note: string | null; review: { body: string; spoiler: boolean } }[],
) {
  if (!items.length) return { saved: 0, skipped: 0 };
  const { data: existing, error } = await supabase
    .from("book_reviews")
    .select("book_id")
    .in(
      "book_id",
      items.map((i) => i.bookId),
    );
  if (error) return { saved: 0, skipped: items.length };
  const reviewed = new Set(existing.map((r) => r.book_id));
  let saved = 0,
    skipped = 0;
  for (const { bookId, note, review } of items) {
    if (reviewed.has(bookId) || review.body.length > REVIEW_MAX) {
      skipped++;
      continue;
    }
    const { error: insertError } = await supabase.from("book_reviews").insert({
      book_id: bookId,
      user_id: userId,
      body: review.body,
      spoiler: review.spoiler,
      visibility: "private",
    });
    if (insertError) {
      skipped++;
      continue;
    }
    reviewed.add(bookId);
    saved++;
    if (note?.trim() === review.body) await saveNote(supabase, userId, bookId, "");
  }
  return { saved, skipped };
}

/** Run `task` over `items`, four at a time; returns how many failed. */
async function inBatches<T>(items: T[], task: (item: T) => Promise<void>): Promise<number> {
  let failed = 0;
  for (let i = 0; i < items.length; i += 4) {
    const results = await Promise.allSettled(items.slice(i, i + 4).map(task));
    failed += results.filter((r) => r.status === "rejected").length;
  }
  return failed;
}

async function ownBooks() {
  const { supabase, claims } = await requireUser();
  const books = await fetchAllRows<UserBook>((from, to) =>
    supabase
      .from("library_books")
      .select("*")
      .eq("user_id", claims.sub)
      .order("id")
      .range(from, to),
  );
  return { supabase, userId: claims.sub, books };
}

/**
 * Save up to 200 parsed rows. New books are inserted; books already in the
 * library get only their blank fields filled (legacy mergeGoodreadsBook).
 * The duplicate check runs here against the reader's own books.
 */
export async function importGoodreadsBatch(rows: unknown): Promise<ImportBatchResult> {
  const parsed = z.array(importRow).min(1).max(IMPORT_BATCH).safeParse(rows);
  if (!parsed.success)
    return {
      error: "Some rows in this file could not be read. Check that it is a Goodreads export.",
    };
  const { supabase, userId, books } = await ownBooks();
  const limited = rateLimit(`goodreads-import:${userId}`, { limit: 60, windowMs: 60 * 60_000 });
  if (!limited.ok) return { error: "Too many imports in a short time. Try again later." };

  const plan = prepareGoodreadsImport(parsed.data, books);
  let order = books.reduce((max, b) => Math.max(max, b.shelf_order || 0), 0);
  // CSV values are the reader's own: the ISBN may pick a shared edition, and
  // everything else is kept as their overrides (docs/CATALOG_SPLIT.md section 3).
  const idOf = new Map<object, string>();
  const inserts = plan.additions.map((row) => ({
    ...(Object.fromEntries(
      IMPORT_COLUMNS.map((k) => [k, (row as Record<string, unknown>)[k]]),
    ) as Partial<UserBook>),
    id: (() => {
      const id = crypto.randomUUID();
      idOf.set(row, id);
      return id;
    })(),
    shelf_order: ++order,
  }));
  const ids: string[] = [];
  const failed = await inBatches(inserts, async (book) => {
    const { error } = await addBook(supabase, userId, book);
    if (error) throw new Error(error);
    ids.push(book.id);
  });
  if (failed === inserts.length && inserts.length)
    return { error: "Could not save the imported books." };
  for (const merged of plan.updates) {
    const before = books.find((b) => b.id === merged.id)!;
    const changes = Object.fromEntries(
      IMPORT_COLUMNS.filter(
        (k) => JSON.stringify(merged[k] ?? null) !== JSON.stringify(before[k] ?? null),
      ).map((k) => [k, merged[k]]),
    ) as Partial<UserBook>;
    const { error } = await saveBook(supabase, userId, before, changes);
    if (error) return { error: "Could not update an existing book." };
  }
  ids.push(
    ...plan.all
      .map((b) => (b as { id?: string }).id)
      .filter((id): id is string => !!id && books.some((x) => x.id === id)),
  );
  const reviews = await importReviews(
    supabase,
    userId,
    plan.reviews.flatMap(({ book, existing, review }) => {
      const bookId = existing ? (existing as UserBook).id : idOf.get(book);
      // A new book that failed to save has no id here; its review is skipped with it.
      return bookId && (existing || ids.includes(bookId))
        ? [{ bookId, note: existing ? (existing as UserBook).notes : null, review }]
        : [];
    }),
  );
  const shelves = await importShelves(
    supabase,
    userId,
    plan.shelfLinks.flatMap(({ book, existing, shelves }) => {
      const bookId = existing ? (existing as UserBook).id : idOf.get(book);
      return bookId && (existing || ids.includes(bookId)) ? [{ bookId, shelves }] : [];
    }),
  );
  revalidatePath("/library");
  revalidateShelf();
  revalidatePath("/library/shelves");
  return {
    shelvesCreated: shelves.created,
    shelved: shelves.shelved,
    reviews: reviews.saved,
    reviewsSkipped: reviews.skipped,
    ...(failed
      ? {
          error: `${failed} book${failed === 1 ? "" : "s"} could not be saved. Import the file again to retry them.`,
        }
      : {}),
    added: inserts.length - failed,
    updated: plan.updates.length,
    skipped: plan.skipped.length,
    existing: plan.existing,
    ids: [...new Set(ids)],
  };
}

/** The reader's books that are still missing catalog metadata (legacy "Fill missing metadata"). */
export async function booksNeedingMetadata(): Promise<string[]> {
  const { books } = await ownBooks();
  return books.filter(needsImportEnrichment).map((b) => b.id);
}

export type EnrichResult = {
  error?: string;
  saved?: number;
  genreFilled?: number;
  editionMatched?: number;
  unresolved?: number;
  errors?: number;
};

/**
 * Fill blank catalog fields on a few of the reader's books. Runs on the server
 * so the Google key stays here and Open Library sees one paced client.
 * Only ENRICH_FIELDS that were blank can change; covers must be allow-listed.
 */
export async function enrichBooks(ids: unknown): Promise<EnrichResult> {
  const parsed = z.array(z.guid()).min(1).max(ENRICH_BATCH).safeParse(ids);
  if (!parsed.success) return { error: "Choose books to look up." };
  const { supabase, claims } = await requireUser();
  const limited = rateLimit(`enrich:${claims.sub}`, { limit: 150, windowMs: 60 * 60_000 });
  if (!limited.ok)
    return {
      error:
        "Metadata lookups are paused for a while to respect the catalogs’ limits. Try again later.",
    };
  const { data: books } = await supabase
    .from("library_books")
    .select("*")
    .eq("user_id", claims.sub)
    .in("id", parsed.data);
  if (!books?.length)
    return { saved: 0, genreFilled: 0, editionMatched: 0, unresolved: 0, errors: 0 };
  const result = await enrichAfterGoodreadsImport(books, {
    googleKey: catalogServer().googleKey,
    // The server's catalog client already paces Open Library for everyone.
    pacingMs: 0,
    // Series totals stay a per-book lookup on the book page.
    seriesConfigured: async () => false,
    save: async (book) => {
      const changes = Object.fromEntries(ENRICH_FIELDS.map((k) => [k, book[k] ?? null]));
      changes.cover_url = allowedCoverUrl(changes.cover_url as string | null) ?? null;
      // Found by search, so kept as this reader's overrides unless they match the catalog.
      const before = books.find((b) => b.id === book.id)!;
      const { error } = await saveBook(supabase, claims.sub, before, changes as Partial<UserBook>);
      if (error) throw new Error(error);
    },
  });
  revalidatePath("/library");
  revalidateShelf();
  return {
    saved: result.saved,
    genreFilled: result.genreFilled,
    editionMatched: result.editionMatched,
    unresolved: result.unresolved,
    errors: result.errors,
  };
}

export type BulkMode = "editions" | "genres";

/** Book ids for a bulk catalog action: books without an edition, or the whole library. */
export async function booksForBulk(mode: BulkMode): Promise<string[]> {
  const { books } = await ownBooks();
  return (mode === "editions" ? books.filter((b) => !b.edition_key) : books).map((b) => b.id);
}

/**
 * Legacy "Match editions" (fill blank edition details where the catalogs agree
 * on several fields) and "Refresh genres" (replace genres with the catalog's
 * standardized ones; covers and everything else untouched).
 */
export async function bulkCatalogUpdate(ids: unknown, mode: unknown): Promise<EnrichResult> {
  const parsed = z.array(z.guid()).min(1).max(ENRICH_BATCH).safeParse(ids);
  const kind = z.enum(["editions", "genres"]).safeParse(mode);
  if (!parsed.success || !kind.success) return { error: "Choose books to look up." };
  const { supabase, claims } = await requireUser();
  const limited = rateLimit(`enrich:${claims.sub}`, { limit: 150, windowMs: 60 * 60_000 });
  if (!limited.ok)
    return {
      error:
        "Metadata lookups are paused for a while to respect the catalogs’ limits. Try again later.",
    };
  const { data: books } = await supabase
    .from("library_books")
    .select("*")
    .eq("user_id", claims.sub)
    .in("id", parsed.data);
  const result = { saved: 0, genreFilled: 0, editionMatched: 0, unresolved: 0, errors: 0 };
  const { googleKey } = catalogServer();
  for (const book of books ?? []) {
    try {
      let changes: Partial<UserBook> | null = null;
      if (kind.data === "editions") {
        const lookup = await enrichBookMetadata(book, googleKey, {
          preserveCover: true,
          matchEdition: true,
        });
        const updated = applyTrustedMetadata(book, lookup);
        if (metadataChanged(book, updated)) {
          changes = Object.fromEntries(
            ENRICH_FIELDS.map((k) => [k, updated[k] ?? null]),
          ) as Partial<UserBook>;
          changes.cover_url = allowedCoverUrl(changes.cover_url) ?? null;
          if (!book.edition_key && updated.edition_key) result.editionMatched++;
        }
        if (!updated.edition_key) result.unresolved++;
      } else {
        const lookup = await enrichBookMetadata(book, googleKey, {
          preserveCover: true,
          forceGenres: true,
        });
        if (
          lookup.genres?.length &&
          JSON.stringify(lookup.genres) !== JSON.stringify(book.genres ?? [])
        ) {
          changes = { genres: lookup.genres, work_key: lookup.work_key || book.work_key };
          result.genreFilled++;
        } else if (!lookup.genres?.length) result.unresolved++;
      }
      if (changes) {
        const { error } = await saveBook(supabase, claims.sub, book, changes);
        if (error) throw new Error(error);
        result.saved++;
      }
    } catch {
      result.errors++;
    }
  }
  revalidatePath("/library");
  revalidateShelf();
  return result;
}
