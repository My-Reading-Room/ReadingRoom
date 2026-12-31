/**
 * The superlatives in an annual Replay: record days, first and last books,
 * lengths, speeds, ratings, rereads, new authors, series and the longest wait.
 * Pure functions over a recap's own rows. Anything without real data is null or
 * empty, so its line is hidden rather than guessed.
 */
import { WEEKDAYS } from "./reading-habits";
import { readingPasses } from "./reading-history";
import { readingSpeedStats } from "./reading-metrics";
import type { ReadingReplay } from "./reading-replay";
import { seriesKey } from "./series-catalog";
import { seriesMetadata } from "./series-insights";
import { tbrTransitions } from "./tbr-transitions";
import type { BookInput, IsoDate, SessionInput } from "./types";

/** Measured reading a book needs before it can be the fastest or slowest. */
export const MIN_SPEED_MINUTES = 60;

const positive = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
const mean = (values: number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
const byTitle = (a: BookInput, b: BookInput) =>
  String(a.title ?? "").localeCompare(String(b.title ?? ""));
const authorKey = (book: BookInput) =>
  String(book.author ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
const ratingOf = (book: BookInput) => {
  const rating = Number(book.rating);
  return book.rating != null && rating >= 0.25 && rating <= 5 ? rating : null;
};
const mainGenre = (book: BookInput) =>
  (book.genres ?? []).find((g) => typeof g === "string" && g.trim())?.trim() || "Uncategorized";

/** Every book sharing the same extreme value (ties are shown together). */
export type Extreme = { value: number; books: BookInput[] };
type Scored = { book: BookInput; value: number };

/** The lowest and highest scored books; both null unless at least two values differ. */
function extremes(items: Scored[]): { low: Extreme | null; high: Extreme | null } {
  const values = items.map((x) => x.value);
  const min = Math.min(...values),
    max = Math.max(...values);
  if (!items.length || min === max) return { low: null, high: null };
  const at = (value: number): Extreme => ({
    value,
    books: items
      .filter((x) => x.value === value)
      .map((x) => x.book)
      .sort(byTitle),
  });
  return { low: at(min), high: at(max) };
}

/** A record day; `others` counts further days that reached the same value. */
export type RecordDay = { date: IsoDate; value: number; others: number };

type DayTotals = { date: IsoDate; minutes: number; pages: number; sessions: number; books: number };

function recordDay(days: DayTotals[], key: "minutes" | "pages" | "sessions" | "books", least = 1) {
  const value = Math.max(0, ...days.map((d) => d[key]));
  if (value < least) return null;
  const tied = days
    .filter((d) => d[key] === value)
    // Of equal days, the one with more reading time is named, then the earlier one.
    .sort((a, b) => b.minutes - a.minutes || a.date.localeCompare(b.date));
  return { date: tied[0].date, value, others: tied.length - 1 };
}

function recordDays(rows: SessionInput[]) {
  const byDay = new Map<IsoDate, DayTotals & { ids: Set<unknown> }>();
  for (const s of rows) {
    const date = s.session_date as IsoDate;
    const day = byDay.get(date) ?? {
      date,
      minutes: 0,
      pages: 0,
      sessions: 0,
      books: 0,
      ids: new Set(),
    };
    day.minutes += positive(s.duration_minutes);
    day.pages += positive(s.pages_read);
    day.sessions += 1;
    day.books = day.ids.add(s.user_book_id).size;
    byDay.set(date, day);
  }
  const days = [...byDay.values()];
  const weekdays = WEEKDAYS.map((name, id) => ({
    name,
    minutes: days
      .filter((d) => new Date(`${d.date}T12:00:00Z`).getUTCDay() === id)
      .reduce((n, d) => n + d.minutes, 0),
  })).sort((a, b) => b.minutes - a.minutes);
  return {
    minutes: recordDay(days, "minutes"),
    pages: recordDay(days, "pages"),
    // One session or one book in a day is every reading day, not a record.
    sessions: recordDay(days, "sessions", 2),
    books: recordDay(days, "books", 2),
    weekday: weekdays[0].minutes > 0 ? weekdays[0] : null,
  };
}

/** Top three books by number of separate sessions (time breaks ties). */
function mostSessions(rows: SessionInput[], lookup: Map<string, BookInput>) {
  const tally = new Map<string, { sessions: number; minutes: number }>();
  for (const s of rows) {
    const id = String(s.user_book_id);
    const t = tally.get(id) ?? { sessions: 0, minutes: 0 };
    t.sessions += 1;
    t.minutes += positive(s.duration_minutes);
    tally.set(id, t);
  }
  return [...tally]
    .flatMap(([id, t]) => {
      const book = lookup.get(id);
      return book ? [{ book, ...t }] : [];
    })
    .sort((a, b) => b.sessions - a.sessions || b.minutes - a.minutes || byTitle(a.book, b.book))
    .slice(0, 3);
}

/** Authors finished this year with no reading of theirs recorded before it. */
function newAuthors(
  finished: BookInput[],
  books: BookInput[],
  sessions: SessionInput[],
  start: IsoDate,
): string[] | null {
  const year = Number(start.slice(0, 4));
  const earlierIds = new Set(
    sessions
      .filter((s) => s.session_date && s.session_date < start)
      .map((s) => String(s.user_book_id)),
  );
  const known = new Set(
    books
      .filter(
        (b) =>
          earlierIds.has(String(b.id)) ||
          readingPasses(b).some(
            (p) =>
              (p.started_on && p.started_on < start) ||
              (p.finished_on && p.finished_on < start) ||
              (p.finished_year && p.finished_year < year),
          ),
      )
      .map(authorKey)
      .filter(Boolean),
  );
  // With no earlier reading on record every author would look new.
  if (!known.size) return null;
  const found = new Map<string, string>();
  for (const book of [...finished].sort(byTitle)) {
    const key = authorKey(book);
    if (key && !known.has(key) && !found.has(key)) found.set(key, String(book.author).trim());
  }
  return [...found.values()].sort((a, b) => a.localeCompare(b));
}

/** Series whose saved total is known, every numbered book finished, the last of them this year. */
function finishedSeries(books: BookInput[], year: number) {
  const series = new Map<string, { name: string; total: number; years: Map<number, number> }>();
  for (const book of books) {
    const { series_name: name, series_number: number } = seriesMetadata(book);
    const key = seriesKey(name);
    if (!name || !key) continue;
    const entry = series.get(key) ?? { name, total: 0, years: new Map<number, number>() };
    entry.total = Math.max(entry.total, positive(book.series_total));
    const first = Math.min(
      ...readingPasses(book)
        .filter((p) => p.status === "finished" && p.finished_year)
        .map((p) => p.finished_year as number),
    );
    if (number != null && Number.isInteger(number) && Number.isFinite(first))
      entry.years.set(number, Math.min(first, entry.years.get(number) ?? Infinity));
    series.set(key, entry);
  }
  return [...series.values()]
    .filter(({ total, years }) => {
      if (total < 2) return false;
      const finishes = Array.from({ length: total }, (_, i) => years.get(i + 1) ?? Infinity);
      return Math.max(...finishes) === year;
    })
    .map(({ name, total }) => ({ name, total }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The started book that waited longest on the want-to-read list; import dates never count. */
function longestWait(
  books: BookInput[],
  lookup: Map<string, BookInput>,
  start: IsoDate,
  end: IsoDate,
) {
  const [row] = tbrTransitions(books)
    .rows.filter(
      (r) =>
        r.source !== "created_at" &&
        r.started &&
        r.started >= start &&
        r.started <= end &&
        (r.toStart ?? 0) > 0,
    )
    .sort((a, b) => b.toStart! - a.toStart!);
  const book = row && lookup.get(String(row.bookId));
  return book ? { book, days: row.toStart!, approximate: row.approximate } : null;
}

/** Everything the annual cards show beyond buildReadingReplay()'s own totals. */
export function replayHighlights(
  recap: ReadingReplay,
  books: BookInput[],
  sessions: SessionInput[],
) {
  const { period, rows } = recap;
  const lookup = new Map(books.map((b) => [String(b.id), b]));
  const finished = recap.finished.map((x) => x.book);

  const dated = recap.finishPasses
    .filter((x) => x.finished_on)
    .sort((a, b) => a.finished_on!.localeCompare(b.finished_on!) || byTitle(a.book, b.book))
    .map((x) => ({ book: x.book, date: x.finished_on as IsoDate }));

  const lengths = finished
    .map((book) => ({ book, value: positive(book.page_count) }))
    .filter((x) => x.value > 0);
  const length = extremes(lengths);

  // Listening runs at the narrator's pace, so only time with the pages counts.
  const paged = rows.filter((s) => s.activity_mode !== "audiobook");
  const speeds = finished.flatMap((book) => {
    const stats = readingSpeedStats(paged, { bookId: String(book.id) });
    return stats.minutes >= MIN_SPEED_MINUTES && stats.pagesPerHour != null
      ? [{ book, value: stats.pagesPerHour }]
      : [];
  });
  const speed = extremes(speeds);

  const rated = finished.flatMap((book) => {
    const value = ratingOf(book);
    return value == null ? [] : [{ book, value }];
  });
  const rating = extremes(rated);
  const highest =
    rating.high ??
    (rated.length
      ? { value: rated[0].value, books: rated.map((x) => x.book).sort(byTitle) }
      : null);

  return {
    first: dated[0] ?? null,
    last: dated.length > 1 ? dated[dated.length - 1] : null,
    days: recordDays(rows),
    mostSessions: mostSessions(rows, lookup),
    shortest: length.low,
    longest: length.high,
    averageLength: mean(lengths.map((x) => x.value)),
    lengthCount: lengths.length,
    fastest: speed.high,
    slowest: speed.low,
    highestRated: highest,
    lowestRated: rating.low,
    genres: recap.topGenres.slice(0, 4).map((g) => {
      const ratings = rated.filter((x) => mainGenre(x.book) === g.genre).map((x) => x.value);
      return { ...g, averageRating: mean(ratings), ratedCount: ratings.length };
    }),
    rereads: [
      ...new Map(
        recap.finishPasses
          .filter((x) => x.pass.number > 1)
          .map((x) => [String(x.book.id), x.book] as const),
      ).values(),
    ].sort(byTitle),
    newAuthors: newAuthors(finished, books, sessions, period.start),
    series: finishedSeries(books, period.year),
    longestWait: longestWait(books, lookup, period.start, period.visibleEnd),
  };
}

export type ReplayHighlights = ReturnType<typeof replayHighlights>;

/** Friendly wait or gap: "12 days", "5 months", "2 years". */
export function waitText(days: number): string {
  const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  if (days < 60) return plural(days, "day");
  // A few days of slack, so 60 days is 2 months and 730 days is 2 years.
  if (days < 730) return plural(Math.floor((days + 5) / 30.44), "month");
  return plural(Math.floor((days + 5) / 365.25), "year");
}
