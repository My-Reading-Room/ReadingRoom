// A series' books lined up against a reader's shelf: which ones they have, and where the book
// they're viewing sits. Pure: the series comes from src/lib/hardcover.ts, the shelf from Supabase.
import type { SeriesView } from "./hardcover";
import { seriesKey } from "./series-catalog";
import { parseSeriesFromTitle, seriesMetadata } from "./series-insights";
import type { BookStatus } from "./types";

export type ShelfBook = {
  id: string;
  title: string;
  author: string | null;
  status: BookStatus;
  series_name?: string | null;
  series_number?: number | string | null;
};

export type SeriesRow = {
  position: number;
  title: string;
  author: string;
  year: number | null;
  owned: { id: string; status: BookStatus } | null;
  current: boolean;
};

/** Title without a Goodreads "(Series, #1)" suffix, as comparable text. */
const titleKey = (title: string) => seriesKey(parseSeriesFromTitle(title)?.title || title);
const mainTitleKey = (title: string) =>
  seriesKey((parseSeriesFromTitle(title)?.title || title).split(":")[0]);

function sameAuthor(a: string | null, b: string) {
  const left = new Set(
    seriesKey(a)
      .split(" ")
      .filter((w) => w.length > 2),
  );
  if (!left.size || !b) return true; // nothing to contradict the title match
  return seriesKey(b)
    .split(" ")
    .some((word) => left.has(word));
}

/**
 * Rows for every main book, plus any novella or extra the reader owns. A shelf book matches an
 * entry by title (and author), or by its own series name and number; each is used once.
 */
export function seriesWithShelf(
  view: SeriesView,
  shelf: ShelfBook[],
  currentId: string,
): SeriesRow[] {
  const unused = new Map(shelf.map((book) => [book.id, book]));
  const name = seriesKey(view.name);
  const take = (match: (book: ShelfBook) => boolean) => {
    for (const book of unused.values())
      if (match(book)) {
        unused.delete(book.id);
        return book;
      }
    return null;
  };
  const rows: SeriesRow[] = [];
  for (const entry of view.entries) {
    const owned =
      take((book) => {
        const meta = seriesMetadata(book);
        return (
          seriesKey(meta.series_name) === name && Number(meta.series_number) === entry.position
        );
      }) ??
      take(
        (book) =>
          (titleKey(book.title) === titleKey(entry.title) ||
            mainTitleKey(book.title) === mainTitleKey(entry.title)) &&
          sameAuthor(book.author, entry.author),
      );
    if (!entry.main && !owned) continue;
    rows.push({
      position: entry.position,
      title: entry.title,
      author: entry.author,
      year: entry.year,
      owned: owned && { id: owned.id, status: owned.status },
      current: owned?.id === currentId,
    });
  }
  return rows;
}

/** "Dune, #1" for a book's title line, or null when it isn't in a numbered series. */
export function seriesLabel(book: {
  title: string;
  series_name?: string | null;
  series_number?: number | string | null;
}) {
  const { series_name, series_number } = seriesMetadata(book);
  if (!series_name) return null;
  const number = series_number != null ? `, #${Number(series_number)}` : "";
  return `${series_name}${number}`;
}

/** The title without a Goodreads series suffix, which the label shows instead. */
export const plainTitle = (title: string) => parseSeriesFromTitle(title)?.title || title;
