/**
 * The short weekly and monthly recaps on the Insights overview: one sentence, a
 * fair comparison and a few facts. Pure functions over a recap's own totals
 * (buildReadingReplay). Anything without real data is null, so its line is
 * hidden rather than guessed.
 */
import { weekEndSaturday } from "./calendar-week";
import { addDays, datesBetween } from "./insights-period";
import { readingPasses } from "./reading-history";
import type { ReadingReplay, ReplayPeriod } from "./reading-replay";
import { numberInWords, shortDuration } from "./today";
import type { BookInput, IsoDate, SessionInput } from "./types";

export type BriefKind = "week" | "month";
export const isBriefKind = (value: unknown): value is BriefKind =>
  value === "week" || value === "month";

/** Where a finished week or month is read: the Insights overview, on that period. */
export const recapHref = (kind: BriefKind, end?: IsoDate) => {
  const query = new URLSearchParams();
  if (kind === "month") query.set("period", "month");
  if (end) query.set("end", end);
  return query.size ? `/insights?${query}` : "/insights";
};

const plural = (n: number, word: string) => `${numberInWords(n)} ${word}${n === 1 ? "" : "s"}`;
const monthName = (date: IsoDate) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" });

/** "You read on five days and finished Circe." Null for a quiet period. */
export function briefHeadline(recap: ReadingReplay): string | null {
  const titles = recap.finished.map((x) => x.book.title || "a book");
  const finished = !titles.length
    ? ""
    : titles.length <= 2
      ? `finished ${titles.join(" and ")}`
      : `finished ${plural(titles.length, "book")}`;
  const every = recap.activeDays > 0 && recap.activeDays === recap.period.elapsed;
  const read = every
    ? "read every single day"
    : recap.activeDays
      ? `read on ${plural(recap.activeDays, "day")}`
      : "";
  const parts = [read, finished].filter(Boolean);
  if (parts.length) return `You ${parts.join(" and ")}.`;
  // Pages can be logged without minutes, which leaves no reading days to count.
  return recap.sessions ? `You logged ${plural(recap.sessions, "session")}.` : null;
}

/**
 * Reading time beside the period before, stated plainly. Null while a
 * period is still running, and unless the whole one before
 * was tracked and had reading in it, so the comparison is always fair.
 */
export function briefComparison(recap: ReadingReplay): { label: string; value: string } | null {
  const { kind, previousStart, previousEnd } = recap.period;
  const before = recap.previous;
  if (!recap.period.full) return null;
  if (!recap.minutes || !before.minutes) return null;
  if (before.eligibleDays !== datesBetween(previousStart, previousEnd).length) return null;
  const difference = Math.round(recap.minutes - before.minutes);
  return {
    label: `Compared with ${kind === "week" ? "the week before" : monthName(previousStart)}`,
    value:
      difference > 0
        ? `${shortDuration(difference)} more`
        : difference === 0
          ? "The same time"
          : `${shortDuration(recap.minutes)}, then ${shortDuration(before.minutes)}`,
  };
}

/**
 * Books finished in the year up to the end of a month, against that year's own
 * goal. Finishes with only a year count from December, when they must be in.
 */
export function goalByMonthEnd(
  books: BookInput[],
  period: ReplayPeriod,
  target: number | null,
): { done: number; target: number } | null {
  if (period.kind !== "month" || !period.full || !target) return null;
  const year = String(period.year);
  const december = period.end.endsWith("-12-31");
  const done = books.filter((book) =>
    readingPasses(book).some((pass) => {
      if (pass.status !== "finished") return false;
      if (pass.finished_on)
        return pass.finished_on.startsWith(year) && pass.finished_on <= period.end;
      return december && String(pass.finished_year) === year;
    }),
  ).length;
  return { done, target };
}

/** What a short recap adds to the overview's own numbers. */
export function replayBrief(recap: ReadingReplay, books: BookInput[], yearTarget: number | null) {
  const topGenre = recap.genreBasis === "logged minutes" ? recap.topGenres[0]?.genre : null;
  return {
    headline: briefHeadline(recap),
    comparison: briefComparison(recap),
    topGenre: topGenre && topGenre !== "Uncategorized" ? topGenre : null,
    yearGoal: goalByMonthEnd(books, recap.period, yearTarget),
  };
}

/** The first day with logged reading, where stepping back through recaps stops. */
export function firstReadingDay(
  sessions: SessionInput[],
  trackingStart: IsoDate | null,
): IsoDate | null {
  let first: IsoDate | null = null;
  for (const { session_date: day } of sessions) {
    if (!day || (trackingStart && day < trackingStart)) continue;
    if (!first || day < first) first = day;
  }
  return first;
}

/** Days a finished period is announced on Today: until the next week, or two weeks for a month. */
const NOTE_DAYS: Record<BriefKind, number> = { week: 7, month: 14 };

export function noteIsFresh(kind: BriefKind, end: IsoDate, today: IsoDate): boolean {
  return today > end && today <= addDays(end, NOTE_DAYS[kind]);
}

/** On a Saturday with reading that week, tomorrow brings a recap worth mentioning. */
export function recapTomorrow(today: IsoDate, weekMinutes: number): boolean {
  return weekMinutes > 0 && weekEndSaturday(today) === today;
}
