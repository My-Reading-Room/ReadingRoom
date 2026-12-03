import { isTrackingDate } from "./tracking-start";
import { readingPasses } from "./reading-history";
import { seriesMetadata } from "./series-insights";
import { tbrStart } from "./tbr-transitions";
import type { BookInput, IsoDate, SessionInput } from "./types";

export function libraryDataCoverage(books: BookInput[], sessions: SessionInput[], today: IsoDate) {
  const measured = new Set(
    sessions
      .filter(
        (s) =>
          Number.isFinite(Number(s.duration_minutes)) &&
          Number(s.duration_minutes) > 0 &&
          isTrackingDate(s.session_date) &&
          s.session_date <= today,
      )
      .map((s) => s.user_book_id),
  );
  const active = books.filter((b) => b.status === "finished" || b.status === "reading");
  const hasDate = (value: unknown) => isTrackingDate(value) && value <= today;
  const entries = active.map((book) => {
    const pass = readingPasses(book).at(-1);
    const series = seriesMetadata(book);
    return {
      book,
      start: hasDate(pass?.started_on) || hasDate(book.started_on),
      finish: hasDate(pass?.finished_on) || hasDate(book.finished_on),
      timed: measured.has(book.id),
      genre: Boolean(book.genres?.some((value) => value.trim())),
      series: Boolean(series.series_name && series.series_number !== null),
    };
  });
  const entriesByBook = new Map(entries.map((entry) => [entry.book, entry]));
  const finished = entries.filter(({ book }) => book.status === "finished");
  return {
    active: entries.length,
    finished: finished.length,
    started: entries.filter((x) => x.start).length,
    datedFinishes: finished.filter((x) => x.finish).length,
    timed: entries.filter((x) => x.timed).length,
    genre: entries.filter((x) => x.genre).length,
    series: entries.filter((x) => x.series).length,
    review: books.flatMap((book) => {
      const entry = entriesByBook.get(book);
      const tbr = tbrStart(book);
      const reasons = [
        ...(entry && !entry.start ? ["Missing start date"] : []),
        ...(entry && book.status === "finished" && !entry.finish
          ? ["Missing exact finish date"]
          : []),
        ...(tbr?.approximate && (book.status === "tbr" || tbr.source === "goodreads_added_on")
          ? [
              tbr.source === "goodreads_added_on"
                ? "Goodreads Date Added is approximate"
                : "TBR age uses the library creation date",
            ]
          : []),
        ...(!tbr && book.status === "tbr" ? ["Missing TBR date"] : []),
      ];
      return reasons.length ? [{ book, reasons }] : [];
    }),
  };
}
