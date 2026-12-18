// Switching a book to another edition of the same work (Cy's PR #51
// EditionSwitch, reworked for the catalog split). Pure: no I/O.
//
// Each session keeps the edition it was logged in (reading_sessions.edition_id),
// so earlier sessions never need to fit the new edition. Only the book's
// current page moves across, and the reader confirms it.
import type { CatalogBook } from "./catalog";
import { parseSeriesFromTitle } from "./series-insights";
import type { CatalogField } from "./book-write";

/**
 * Catalog fields that belong to a printing. Switching takes these from the new
 * edition (clearing the reader's overrides); work-level fields such as title,
 * author, series and description keep whatever the reader sees now.
 */
export const EDITION_FIELDS = [
  "asin",
  "publisher",
  "page_count",
  "height_mm",
  "thickness_mm",
  "cover_url",
  "binding",
  "edition_year",
  "published_year",
] as const satisfies readonly CatalogField[];

const identity = (value: unknown) =>
  String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
const titleKey = (title: unknown) => identity(parseSeriesFromTitle(title)?.title ?? title);

/**
 * Whether a catalog edition is the same work as the reader's book: by Open
 * Library work key when both have one, otherwise by title and author.
 */
export function sameWork(
  book: { title?: string | null; author?: string | null; work_key?: string | null },
  edition: Pick<CatalogBook, "title" | "author" | "work_key">,
): boolean {
  if (book.work_key && edition.work_key) return book.work_key === edition.work_key;
  const author = identity(book.author);
  return (
    !!author &&
    author === identity(edition.author) &&
    titleKey(book.title) === titleKey(edition.title)
  );
}

/** The same place in a book of a different length, rounded; null when either length is unknown. */
export function suggestedPage(
  currentPage: number,
  fromPages: number | null | undefined,
  toPages: number | null | undefined,
): number | null {
  if (!fromPages || !toPages || fromPages <= 0 || toPages <= 0) return null;
  const page = Math.round((Math.max(0, currentPage) / fromPages) * toPages);
  return Math.min(toPages, Math.max(0, page));
}

/**
 * The current page to save with the switch, or why it can't be. A finished
 * book is at the new edition's last page; otherwise the reader's page must fit.
 */
export function pageAfterSwitch(
  book: { status?: string | null; current_page?: number | null },
  requested: unknown,
  newPageCount: number | null,
): { page: number } | { error: string } {
  if (book.status === "finished" && newPageCount) return { page: newPageCount };
  const raw = typeof requested === "string" ? requested.trim() : requested;
  const page = raw === "" || raw == null ? Number(book.current_page ?? 0) : Number(raw);
  if (!Number.isInteger(page) || page < 0)
    return { error: "Enter the page you're on in the new edition." };
  if (newPageCount && page > newPageCount)
    return { error: `That edition has ${newPageCount} pages. Enter a page up to ${newPageCount}.` };
  return { page };
}
