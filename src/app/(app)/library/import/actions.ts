"use server";

import { z } from "zod";

import { fetchAllRows } from "@/data/fetch-all";
import { coverByISBN, enrichBookMetadata } from "@/lib/catalog";
import { isValidISBN, normalizeISBN } from "@/lib/book-detail-metadata";
import { matchGoodreadsBook, identityText, planDateEvidence } from "@/lib/goodreads-review";
import { isbn13ForEdition } from "@/lib/chapter-sourcing";
import { isTrackingDate } from "@/lib/tracking-start";
import { reviewItem, reviewLibrary, stageReview } from "@/data/reviewed-library";
import { localToday } from "@/utils/local-today";
import type { ChangeFields, ReviewIssue } from "@/lib/library-changes";
import { ENRICH_BATCH, IMPORT_BATCH } from "@/lib/import-limits";
import {
  applyTrustedMetadata,
  catalogMetadataPatch,
  needsImportEnrichment,
} from "@/lib/import-enrichment";
import { rateLimit } from "@/utils/api/rate-limit";
import { catalogServer } from "@/utils/catalog-server";
import { requireUser } from "@/utils/supabase/server";

const date = z
  .string()
  .refine(isTrackingDate)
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
    goodreads_book_id: z
      .string()
      .regex(/^\d{1,30}$/)
      .nullish()
      .transform((v) => v ?? null),
    custom_shelves: z
      .array(
        z.object({
          key: z.string().min(1).max(120),
          name: z.string().trim().min(1).max(120),
          position: z.number().int().min(1).max(2147483647).nullable(),
        }),
      )
      .max(60)
      .default([]),
    inputKey: z.string().min(1).max(20),
    _csvFinished: date,
    resolution: z.union([z.guid(), z.literal("new")]).optional(),
  })
  .strip();

const EXISTING_CSV_FIELDS = [
  "isbn",
  "published_year",
  "edition_year",
  "original_published_year",
  "publisher",
  "binding",
  "page_count",
  "genres",
  "series_name",
  "series_number",
  "goodreads_added_on",
  "tbr_added_on",
  "rating",
  "started_on",
  "finished_on",
  "read_history",
  "goodreads_book_id",
] as const;

async function ownBooks() {
  return reviewLibrary();
}

export async function previewGoodreadsCsv(
  batch: string,
  source: string,
  rows: unknown,
  shelvesOnly = false,
) {
  const parsed = z.array(importRow).min(1).max(IMPORT_BATCH).safeParse(rows);
  if (!parsed.success || !z.guid().safeParse(batch).success) {
    return { error: "Some CSV rows could not be read. Check their dates and field lengths." };
  }
  const { supabase, userId, books } = await ownBooks();
  const limit = rateLimit(`csv-preview:${userId}`, { limit: 220, windowMs: 3_600_000 });
  if (!limit.ok) return { error: "Too many CSV preview requests. Try again later." };
  const [pending, shelves, memberships] = await Promise.all([
    fetchAllRows((from, to) =>
      supabase
        .from("library_change_items")
        .select("book_id,after_fields,create_book,book_label")
        .eq("user_id", userId)
        .eq("batch_id", batch)
        .order("id")
        .range(from, to),
    ),
    fetchAllRows((from, to) =>
      supabase
        .from("personal_shelves")
        .select("id,source_key")
        .eq("user_id", userId)
        .order("id")
        .range(from, to),
    ),
    fetchAllRows((from, to) =>
      supabase
        .from("personal_shelf_books")
        .select("book_id,shelf_id")
        .order("shelf_id")
        .order("book_id")
        .range(from, to),
    ),
  ]);
  const shelfKeys = new Map(shelves.map((s) => [s.id, s.source_key]));
  const currentTags = new Set(memberships.map((s) => `${s.book_id}|${shelfKeys.get(s.shelf_id)}`));
  const ids = new Set(pending.map((x) => x.book_id));
  const seen = new Set<string>();
  const identityKey = (id: string | null, isbn: string | null, title: string, author: string) =>
    id
      ? `id:${id}`
      : isbn13ForEdition(isbn)
        ? `isbn:${isbn13ForEdition(isbn)}`
        : `title:${identityText(title)}:${identityText(author)}`;
  for (const p of pending) {
    const values = p.after_fields as ChangeFields;
    const matched = books.find((b) => b.id === p.book_id);
    seen.add(
      identityKey(
        String(values.goodreads_book_id ?? matched?.goodreads_book_id ?? "") || null,
        String(values.isbn ?? matched?.isbn ?? "") || null,
        p.book_label,
        String(values.author ?? matched?.author ?? ""),
      ),
    );
  }
  const issues: ReviewIssue[] = [];
  const proposals = parsed.data.map(
    ({ custom_shelves, inputKey, resolution, _csvFinished, ...row }) => {
      const key = identityKey(row.goodreads_book_id, row.isbn, row.title, row.author);
      if (seen.has(key)) {
        issues.push({ label: row.title, reason: "Duplicate input record." });
        return null;
      }
      seen.add(key);
      const match = matchGoodreadsBook(row, books);
      const explicit =
        match.kind === "conflict" && resolution && resolution !== "new"
          ? match.candidates.find((b) => b.id === resolution)
          : undefined;
      const distinct = match.kind === "conflict" && resolution === "new";
      if (match.kind === "conflict" && !explicit && !distinct) {
        issues.push({
          label: row.title,
          reason: match.method + " needs review.",
          inputKey,
          candidates: match.candidates
            .filter(
              (b) =>
                !row.goodreads_book_id ||
                !b.goodreads_book_id ||
                b.goodreads_book_id === row.goodreads_book_id,
            )
            .map((b) => ({
              id: b.id,
              label: `${b.title} · ${b.author}${b.isbn ? " · " + b.isbn : ""}`,
            })),
        });
        return null;
      }
      const ambiguousHistory =
        matchGoodreadsBook({ title: row.title }, books).kind === "conflict" ||
        match.kind === "conflict";
      if (ambiguousHistory) {
        row.started_on = null;
        row.finished_on = row.status === "finished" ? (_csvFinished ?? null) : null;
        row.read_history = [];
      }
      const book = match.kind === "match" ? match.book : (explicit ?? null);
      if (book && ids.has(book.id)) {
        issues.push({
          label: row.title,
          reason: "Another reviewed row already targets this library book.",
        });
        return null;
      }
      if (shelvesOnly && !book) {
        issues.push({ label: row.title, reason: "No existing match for this shelf membership." });
        return null;
      }
      const tags = custom_shelves.filter((sh) => !book || !currentTags.has(`${book.id}|${sh.key}`));
      let patch: ChangeFields;
      if (!book) patch = { ...row, ...(row.isbn ? { cover_url: coverByISBN(row.isbn) } : {}) };
      else {
        patch = {};
        const differentEdition = Boolean(
          row.isbn && book.isbn && isbn13ForEdition(row.isbn) !== isbn13ForEdition(book.isbn),
        );
        const editionFields = new Set([
          "isbn",
          "publisher",
          "binding",
          "page_count",
          "published_year",
          "edition_year",
        ]);
        for (const field of EXISTING_CSV_FIELDS) {
          const old = book[field],
            value = row[field];
          if (
            (old != null && old !== "" && (!Array.isArray(old) || old.length)) ||
            value == null ||
            value === "" ||
            (Array.isArray(value) && !value.length) ||
            (differentEdition && editionFields.has(field)) ||
            (field === "finished_on" && book.status !== "finished")
          )
            continue;
          patch[field] = value;
        }
        if (patch.isbn && !book.cover_url) patch.cover_url = coverByISBN(String(patch.isbn));
        if (patch.started_on && book.finished_on && String(patch.started_on) > book.finished_on)
          delete patch.started_on;
        if (patch.finished_on && book.started_on && String(patch.finished_on) < book.started_on)
          delete patch.finished_on;
        // Supplemental title-only reading histories may never cross an edition conflict.
        if (differentEdition || match.kind === "conflict") {
          delete patch.read_history;
          delete patch.started_on;
          delete patch.finished_on;
        }
      }
      const method = explicit
        ? "Reviewed match"
        : distinct
          ? "Reviewed separate edition"
          : match.method;
      const item = reviewItem(
        batch,
        "csv",
        `${source.slice(0, 160)} · ${method}`,
        book,
        shelvesOnly ? {} : patch,
        tags.map((tag) => ({ ...tag, position: tag.position ?? null })),
      );
      if (item) ids.add(item.book_id ?? null);
      else
        issues.push({
          label: row.title,
          reason: "This book already has the supplied fields and shelves.",
        });
      return item;
    },
  );
  return { items: await stageReview(supabase, proposals), issues };
}

const evidence = z.object({
  title: z.string().max(500).optional(),
  author: z.string().max(300).optional(),
  isbn: z.string().max(24).optional(),
  goodreads_book_id: z
    .string()
    .regex(/^\d{1,30}$/)
    .nullish(),
  type: z.enum(["reading", "finished", "tbr"]),
  start: date,
  end: date,
  date,
  invalid: z.boolean().optional(),
});

export async function previewGoodreadsDates(batch: string, records: unknown, sources: string) {
  const parsed = z.array(evidence).min(1).max(2500).safeParse(records);
  if (!parsed.success || !z.guid().safeParse(batch).success)
    return { error: "Choose a supported Goodreads JSON file with usable records." };
  const { supabase, books } = await ownBooks();
  const plan = planDateEvidence(
    parsed.data.map((record) => ({
      ...record,
      start: record.start ?? null,
      end: record.end ?? null,
      date: record.date ?? null,
    })),
    books,
    await localToday(),
  );
  const review = plan.changes.map(({ book, fields, methods }) =>
    reviewItem(batch, "dates", `${sources.slice(0, 160)} · ${methods.join(", ")}`, book, fields),
  );
  return { items: await stageReview(supabase, review), issues: plan.issues, counts: plan.counts };
}

/** The reader's books that are still missing catalog metadata (legacy "Fill missing metadata"). */
export async function booksNeedingMetadata(): Promise<string[]> {
  const { books } = await ownBooks();
  return books.filter(needsImportEnrichment).map((b) => b.id);
}

export type BulkMode = "editions" | "genres";

/** Book ids for a bulk catalog action: books without an edition, or the whole library. */
export async function booksForBulk(mode: BulkMode): Promise<string[]> {
  const { books } = await ownBooks();
  return (mode === "editions" ? books.filter((b) => !b.edition_key) : books).map((b) => b.id);
}

export async function seriesBackfillQueue() {
  const { books } = await ownBooks();
  const { bulkSeriesGroups } = await import("@/lib/series-backfill");
  return bulkSeriesGroups(books).map(({ key, name, author, eligible, manual, books: members }) => ({
    key,
    name,
    author,
    eligible,
    manual,
    total: members.length,
  }));
}

export async function previewSeriesGroup(batch: string, key: string) {
  if (!z.guid().safeParse(batch).success || typeof key !== "string" || key.length > 700)
    return { error: "Choose a valid series." };
  const { supabase, books } = await ownBooks();
  const { bulkSeriesGroups, confirmBulkSeries } = await import("@/lib/series-backfill");
  const { lookupSeriesOnServer, seriesChanges } = await import("@/utils/series-catalog-server");
  const { serverEnv } = await import("@/utils/server-env");
  if (!serverEnv.listOfBooksApiKey()) return { error: "Series catalog lookup is not configured." };
  const group = bulkSeriesGroups(books).find((g) => g.key === key);
  if (!group) return { error: "This series is no longer in your library." };
  const { data: reserved, error: reservationError } = await supabase.rpc(
    "reserve_series_bulk_lookup",
    { p_query: group.name },
  );
  if (reservationError || !reserved)
    return { error: "Bulk series lookup limit reached. Resume after the current quota window." };
  const result = await lookupSeriesOnServer({ series: group.name });
  if (result === "unconfigured" || !result)
    return { error: "The catalog did not return a usable result. Retry or skip this group." };
  const matched = group.books.filter((book) => confirmBulkSeries(book, result));
  const confirmed = new Date().toISOString();
  const proposals = matched.map((book) => {
    const patch = seriesChanges(book, result);
    return reviewItem(
      batch,
      "series",
      "List Of Books · exact series, author, and installment",
      book,
      {
        ...patch,
        series_source_url: book.series_source_url ?? result.url,
        series_checked_at: confirmed,
      } as ChangeFields,
    );
  });
  return {
    items: await stageReview(supabase, proposals),
    unmatched: group.books.length - matched.length,
    unknown: result.totalBooks == null ? 1 : 0,
  };
}

export async function previewExistingCatalog(batch: string, ids: unknown, mode: unknown) {
  const parsed = z.array(z.guid()).min(1).max(ENRICH_BATCH).safeParse(ids);
  const kind = z.enum(["fill", "editions", "genres"]).safeParse(mode);
  if (!parsed.success || !kind.success || !z.guid().safeParse(batch).success)
    return { error: "Choose books to review." };
  const { supabase, claims } = await requireUser();
  const limit = rateLimit(`catalog-preview:${claims.sub}`, { limit: 150, windowMs: 3_600_000 });
  if (!limit.ok) return { error: "Catalog lookup is paused. Resume later." };
  const { data: books, error } = await supabase
    .from("user_books")
    .select("*")
    .eq("user_id", claims.sub)
    .in("id", parsed.data);
  if (error) return { error: "Could not load your selected books." };
  const { googleKey } = catalogServer();
  const proposals = [];
  const issues: ReviewIssue[] = [];
  for (const book of books ?? []) {
    try {
      const lookup = await enrichBookMetadata(book, googleKey, {
        preserveCover: true,
        matchEdition: kind.data === "editions",
        forceGenres: kind.data === "genres",
      });
      const changes =
        kind.data === "genres"
          ? lookup.genres?.length
            ? { genres: lookup.genres }
            : {}
          : catalogMetadataPatch(book, applyTrustedMetadata(book, lookup));
      const plan = reviewItem(
        batch,
        "catalog",
        "Open Library / Google Books · catalog suggestion",
        book,
        changes as ChangeFields,
      );
      if (plan) proposals.push(plan);
      else issues.push({ label: book.title, reason: "No suitable changes found." });
    } catch {
      issues.push({
        label: book.title,
        reason: "Lookup did not complete. Try this book again later.",
      });
    }
  }
  return { items: await stageReview(supabase, proposals), issues };
}

export async function pendingCatalogReview(batch: string) {
  if (!z.guid().safeParse(batch).success) return [];
  const { supabase, claims } = await requireUser();
  return fetchAllRows((from, to) =>
    supabase
      .from("library_change_items")
      .select("*")
      .eq("user_id", claims.sub)
      .eq("batch_id", batch)
      .in("kind", ["series", "catalog"])
      .order("created_at")
      .order("id")
      .range(from, to),
  );
}
