import { allowedCoverUrl } from "./cover-hosts";
import { identityText } from "./goodreads-review";
import { parseSeriesFromTitle } from "./series-insights";
import type { CatalogBook } from "./catalog";
import type { BookInput, SessionInput } from "./types";

const titleKey = (value: unknown) => identityText(parseSeriesFromTitle(value)?.title ?? value);
export function sameCatalogWork(
  book: BookInput,
  candidate: Pick<CatalogBook, "title" | "author" | "work_key" | "key">,
) {
  const key =
    candidate.work_key ?? (/^\/works\/OL\d+W$/.test(candidate.key) ? candidate.key : null);
  if (book.work_key && key) return book.work_key === key;
  const author = identityText(book.author);
  return Boolean(
    author &&
    author === identityText(candidate.author) &&
    titleKey(book.title) === titleKey(candidate.title),
  );
}

export function editionBlockReason(
  book: BookInput,
  sessions: SessionInput[],
  hasChapters: boolean,
  pageCount: number | null,
) {
  if (hasChapters || sessions.some((s) => s.log_type === "chapters")) {
    return "This book has exact chapter maps or chapter logs. An edition with different chapter boundaries needs a separate map before switching.";
  }
  const maximum = pageCount ?? 0;
  if (Number(book.current_page ?? 0) > maximum) {
    return "Current page is outside the new edition’s known page count. Review the book’s progress before switching.";
  }
  if (
    sessions.some((s) => Number(s.end_page ?? 0) > maximum || Number(s.pages_read ?? 0) > maximum)
  ) {
    return "A saved reading session exceeds the new edition’s known page count. Keep this edition to preserve its recorded pages.";
  }
  return null;
}

export function editionFields(book: BookInput, edition: CatalogBook, replaceCover: boolean) {
  const cover = replaceCover ? allowedCoverUrl(edition.cover_url) : null;
  return {
    isbn: edition.isbn || null,
    work_key: edition.work_key || book.work_key || null,
    edition_key: edition.edition_key || edition.key,
    page_count: edition.page_count,
    publisher: edition.publisher || null,
    binding: edition.binding,
    edition_year: edition.edition_year,
    ...(cover ? { cover_url: cover } : {}),
  };
}
