import { identityText } from "./goodreads-review";
import { seriesMetadata, parseSeriesFromTitle } from "./series-insights";
import type { BookInput } from "./types";
import type { SeriesLookup } from "./series-catalog";

export const bulkSeriesKey = (name: string, author: string) =>
  `${identityText(name)}|${identityText(author)}`;

export function bulkSeriesGroups<B extends BookInput & { id: string }>(books: B[]) {
  const groups = new Map<
    string,
    { key: string; name: string; author: string; books: B[]; eligible: number; manual: number }
  >();
  for (const book of books) {
    const name = seriesMetadata(book).series_name;
    const author = book.author?.trim();
    if (!name || !author) continue;
    const key = bulkSeriesKey(name, author);
    const group = groups.get(key) ?? { key, name, author, books: [], eligible: 0, manual: 0 };
    group.books.push(book);
    if (!book.series_name || book.series_number == null || book.series_total == null)
      group.eligible++;
    if (
      book.series_total_source === "manual" ||
      (book.series_total != null && !book.series_total_source)
    )
      group.manual++;
    groups.set(key, group);
  }
  return [...groups.values()].sort(
    (a, b) => a.name.localeCompare(b.name) || a.author.localeCompare(b.author),
  );
}

export function confirmBulkSeries(book: BookInput, result: SeriesLookup) {
  if (!result.url || !result.author || identityText(book.author) !== identityText(result.author))
    return false;
  if (identityText(seriesMetadata(book).series_name) !== identityText(result.title)) return false;
  const title = identityText(parseSeriesFromTitle(book.title)?.title ?? book.title);
  return result.books.some((b) => identityText(b.title) === title);
}
