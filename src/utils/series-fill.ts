import "server-only";

import { seriesMetadata } from "@/lib/series-insights";
import { seriesWithShelf } from "@/lib/series-shelf";
import type { BookStatus, UserBook } from "@/lib/types";

import { seriesForIsbn, seriesView } from "./catalog-server";

/**
 * Series name and number for a book from Hardcover, filling only blank fields: by the
 * printing's ISBN, else by the series name it already has (matching the book by title).
 * Null when nothing is missing or Hardcover doesn't know.
 */
export async function hardcoverSeriesChanges(book: UserBook): Promise<Partial<UserBook> | null> {
  const current = seriesMetadata(book);
  if (current.series_name && current.series_number != null) return null;
  let found = await seriesForIsbn(book.isbn);
  if (!found && current.series_name) {
    const view = await seriesView({ name: current.series_name, author: book.author });
    const row =
      view &&
      seriesWithShelf(
        view,
        [{ ...book, status: book.status as BookStatus, series_name: null }],
        book.id,
      ).find((r) => r.current);
    if (view && row) found = { series_name: view.name, series_number: row.position, series_id: 0 };
  }
  if (!found) return null;
  const changes: Partial<UserBook> = {};
  if (!current.series_name) changes.series_name = found.series_name;
  if (current.series_number == null) changes.series_number = found.series_number;
  return Object.keys(changes).length ? changes : null;
}
