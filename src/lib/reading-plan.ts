// Reading-pace planner (Cy's PR #51 reader tools, reworked). Pure: forecasts
// when a book will be finished from the reader's own measured pace.
import { currentReadNumber } from "./reading-history";
import type { ActivityMode, BookInput, IsoDate } from "./types";

export type PlanSession = {
  session_date: string | null;
  duration_minutes: number | null;
  pages_read: number | null;
  start_page: number | null;
  end_page: number | null;
  log_type: string | null;
  activity_mode: string | null;
  read_number: number | null;
  edition_id: string | null;
};

export type PaceForecast = {
  /** Fast and slow ends of the reader's recent pace. */
  earliest: IsoDate;
  latest: IsoDate;
  pagesPerHour: number;
  measuredSessions: number;
  remainingPages: number;
  /** To finish by the plan's date (null without one, or once it has passed). */
  perDay: { minutes: number; pages: number } | null;
};

/** Sessions used for pace: the recent dozen or so. */
const RECENT = 12;
/** At least this many measured sessions, on this many different days. */
const MIN_SESSIONS = 3;

function addDays(day: IsoDate, n: number): IsoDate {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const daysBetween = (from: IsoDate, to: IsoDate) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/**
 * Null when there isn't enough to go on: the book isn't being read, its length
 * or page is unknown, or it has fewer than three measured sessions on separate
 * days in this read-through, this edition and this activity mode. Only counted
 * pages (an ending page) measure pace; percentage estimates never do.
 */
export function forecastFinish(
  book: BookInput & { edition_id?: string | null },
  sessions: PlanSession[],
  plan: { minutesPerDay: number; activityMode: ActivityMode; finishBy?: IsoDate | null },
  today: IsoDate,
): PaceForecast | null {
  const pages = Number(book.page_count);
  const current = Number(book.current_page) || 0;
  const minutes = plan.minutesPerDay;
  if (book.status !== "reading" || !(pages > 0) || current >= pages) return null;
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) return null;
  const pass = currentReadNumber(book);
  const measured = sessions
    .filter(
      (s) =>
        (s.read_number ?? 1) === pass &&
        (s.activity_mode || "reading") === plan.activityMode &&
        s.log_type === "pages" &&
        s.start_page != null &&
        s.end_page != null &&
        (s.pages_read ?? 0) > 0 &&
        (s.duration_minutes ?? 0) > 0 &&
        !!s.session_date &&
        s.session_date <= today &&
        (s.edition_id ?? null) === (book.edition_id ?? null),
    )
    .sort((a, b) => b.session_date!.localeCompare(a.session_date!))
    .slice(0, RECENT);
  if (measured.length < MIN_SESSIONS) return null;
  if (new Set(measured.map((s) => s.session_date)).size < MIN_SESSIONS) return null;

  const totalPages = measured.reduce((n, s) => n + s.pages_read!, 0);
  const totalMinutes = measured.reduce((n, s) => n + s.duration_minutes!, 0);
  const pagesPerHour = (totalPages * 60) / totalMinutes;
  const speeds = measured
    .map((s) => (s.pages_read! * 60) / s.duration_minutes!)
    .sort((a, b) => a - b);
  const faster = speeds[Math.ceil((speeds.length - 1) * 0.75)];
  const slower = speeds[Math.floor((speeds.length - 1) * 0.25)];
  const remaining = pages - current;
  // Days of reading `minutes` a day, counting today as the first.
  const daysAt = (speed: number) =>
    Math.min(3650, Math.max(1, Math.ceil((remaining * 60) / (speed * minutes))));
  const left = plan.finishBy ? daysBetween(today, plan.finishBy) + 1 : 0;
  return {
    earliest: addDays(today, daysAt(faster) - 1),
    latest: addDays(today, daysAt(slower) - 1),
    pagesPerHour: Math.round(pagesPerHour),
    measuredSessions: measured.length,
    remainingPages: remaining,
    perDay:
      left > 0
        ? {
            minutes: Math.ceil((remaining * 60) / pagesPerHour / left),
            pages: Math.ceil(remaining / left),
          }
        : null,
  };
}
