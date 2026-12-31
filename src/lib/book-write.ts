// How a reader's book is written after the catalog split (#19, docs/CATALOG_SPLIT.md).
// The app reads library_books, where each catalog field is the reader's override
// or else the shared edition/work value. Writes split a desired record into
// personal columns, identifiers (which choose the edition) and *_override columns.
// Pure: no I/O.
import { normalizeISBN } from "./book-detail-metadata";
import type { CatalogBook } from "./catalog";
import type { UserBook, UserBookRow } from "./types";

/** Catalog fields a reader may override, by their library_books name. */
export const CATALOG_FIELDS = [
  "title",
  "author",
  "asin",
  "description",
  "published_year",
  "publisher",
  "page_count",
  "height_mm",
  "thickness_mm",
  "cover_url",
  "binding",
  "edition_year",
  "original_published_year",
  "series_name",
  "series_number",
  "series_total",
  "series_total_source",
  "series_source_url",
] as const satisfies readonly (keyof UserBook)[];
export type CatalogField = (typeof CATALOG_FIELDS)[number];

/** Identifiers: changing one means a different printing, so a different edition. */
export const IDENTITY_FIELDS = [
  "isbn",
  "edition_key",
  "work_key",
] as const satisfies readonly (keyof UserBook)[];

/** The reader's own columns, written as they are. */
export const PERSONAL_FIELDS = [
  "status",
  "favorite",
  "rating",
  "started_on",
  "finished_on",
  "current_page",
  "shelf_order",
  "tbr_added_on",
  "read_history",
  "goodreads_added_on",
  "goodreads_book_id",
  "genres",
] as const satisfies readonly (keyof UserBook & keyof UserBookRow)[];

export type CatalogValues = Pick<UserBook, CatalogField>;
export type OverrideColumns = { [F in CatalogField as `${F}_override`]: UserBook[F] | null };

/** Identifiers in the shape catalog_resolve_edition takes. */
export type CatalogIds = {
  isbn?: string;
  openlibrary_edition?: string;
  openlibrary_work?: string;
  googlebooks?: string;
};

const OL_EDITION = /^\/books\/OL\d+M$/;
const OL_WORK = /^\/works\/OL\d+W$/;

type Identified = Partial<Pick<UserBook, "isbn" | "edition_key" | "work_key">>;

/**
 * Identifiers for a book. A work key alone doesn't pick a printing, so it is
 * only passed along with an edition-level identifier.
 */
export function catalogIds(book: Identified): CatalogIds {
  const ids: CatalogIds = {};
  const isbn = normalizeISBN(book.isbn ?? "");
  if (isbn) ids.isbn = isbn;
  // Only Open Library and Google keys are stored; others (e.g. "hardcover:1") are ignored.
  const edition = book.edition_key?.trim();
  if (edition?.startsWith("google:")) ids.googlebooks = edition.slice("google:".length);
  else if (edition && OL_EDITION.test(edition)) ids.openlibrary_edition = edition;
  const work = book.work_key?.trim();
  if (Object.keys(ids).length && work && OL_WORK.test(work)) ids.openlibrary_work = work;
  return ids;
}

export const hasEditionIds = (ids: CatalogIds) =>
  Boolean(ids.isbn || ids.openlibrary_edition || ids.googlebooks);

const blank = (value: unknown) => value === null || value === undefined || value === "";
const same = (a: unknown, b: unknown) =>
  (blank(a) && blank(b)) || JSON.stringify(a) === JSON.stringify(b);

/** True when the identifiers in `next` would choose a different edition than `before`. */
export function identityChanged(before: Identified, next: Identified): boolean {
  const a = catalogIds(before),
    b = catalogIds(next);
  return (
    !same(a.isbn, b.isbn) ||
    !same(a.openlibrary_edition, b.openlibrary_edition) ||
    !same(a.googlebooks, b.googlebooks)
  );
}

/**
 * Override columns that make the reader's book show `desired` on top of
 * `catalog`: a value equal to the catalog's (or blank) inherits; anything
 * else is stored for this reader only.
 */
export function overridesFor(
  desired: Partial<UserBook>,
  catalog: Partial<CatalogValues>,
): OverrideColumns {
  return Object.fromEntries(
    CATALOG_FIELDS.map((field) => {
      const value = desired[field];
      return [`${field}_override`, blank(value) || same(value, catalog[field]) ? null : value];
    }),
  ) as OverrideColumns;
}

/** The personal columns present in `changes`. */
export function personalChanges(changes: Partial<UserBook>): Partial<UserBookRow> {
  return Object.fromEntries(
    PERSONAL_FIELDS.filter((field) => field in changes).map((field) => [field, changes[field]]),
  ) as Partial<UserBookRow>;
}

/** Catalog text for a reader's private, unmatchable edition (a book with no identifiers). */
export function privateEditionMeta(book: Partial<UserBook>): Partial<CatalogValues> {
  return Object.fromEntries(
    CATALOG_FIELDS.filter((field) => !blank(book[field])).map((field) => [field, book[field]]),
  ) as Partial<CatalogValues>;
}

/**
 * Identifiers a provider result was fetched by. A work result has no printing,
 * so only its work key is kept.
 */
export function providerIds(book: CatalogBook): CatalogIds {
  const ids = catalogIds({
    isbn: book.isbn,
    edition_key: book.edition_key,
    work_key: book.work_key,
  });
  if (!hasEditionIds(ids) && book.work_key && OL_WORK.test(book.work_key))
    ids.openlibrary_work = book.work_key;
  return ids;
}

/** Catalog fields from a provider result, without the parsers' placeholders. */
export function providerMeta(book: CatalogBook): Partial<CatalogValues> {
  const meta: Partial<CatalogValues> = {
    title: book.title === "Untitled" ? undefined : book.title,
    author: book.author === "Unknown author" ? undefined : book.author,
    publisher: book.publisher || null,
    binding: book.binding || null,
    published_year: book.published_year,
    edition_year: book.edition_year,
    original_published_year: book.original_published_year,
    page_count: book.page_count,
    cover_url: book.cover_url || null,
    description: book.description || null,
    series_name: book.series_name || null,
    series_number: book.series_number ?? null,
  };
  return Object.fromEntries(
    Object.entries(meta).filter(([, v]) => !blank(v)),
  ) as Partial<CatalogValues>;
}
