// Finishing a book with the session just logged (Cy's Batch 04/09, slice 2c).
// Validation only; finish_reading_session saves everything in one transaction.
import { currentReadNumber, finishTimeZone, readingPasses } from "./reading-history";
import { finishFromLoggedSession } from "./session-completion-time";
import type { SessionLogPlan } from "./session-log";
import type { BookInput, SessionInput } from "./types";

export type FinishBookFields = {
  /** The device's time zone (Intl), used only to record a calculated finish time. */
  finishedZone: string;
  /** Quarter stars, or blank to keep the current rating. */
  rating: string;
};

export type FinishBookPlan =
  | { ok: true; date: string; time: string | null; zone: string | null; rating: number | null }
  | { ok: false; error: string };

const isCalendarDay = (day: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const t = Date.parse(`${day}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === day;
};

export function planFinishBook(
  book: BookInput,
  sessions: SessionInput[],
  log: Extract<SessionLogPlan, { ok: true }>,
  fields: FinishBookFields,
  today: string,
): FinishBookPlan {
  const fail = (error: string): FinishBookPlan => ({ ok: false, error });
  if (book.status !== "reading" && book.status !== "tbr")
    return fail("This book is already finished or DNF. Start a reread before finishing it again.");
  const passes = readingPasses(book);
  if (passes.length && passes.at(-1)?.status !== "reading")
    return fail("This reading pass has already ended. Refresh the book before finishing.");
  if (log.session.read_number !== currentReadNumber(book))
    return fail("You can finish only your current reading pass, not an earlier one.");

  // The session's start and minutes decide when it ended. Without a recorded
  // start (or on a daylight-saving change day) the finish stays date-only.
  const zone = finishTimeZone(fields.finishedZone);
  const calculated = finishFromLoggedSession({
    date: log.session.session_date,
    startTime: log.session.start_local_time,
    minutes: log.session.duration_minutes,
    timeZone: zone,
  });
  const finishedOn = calculated?.date ?? log.session.session_date;
  if (!isCalendarDay(finishedOn) || finishedOn > today)
    return fail("This session would end after today. Check its start time and minutes.");
  if (book.started_on && finishedOn < book.started_on)
    return fail("A book can't be finished before it was started.");
  if (
    sessions.some(
      (s) =>
        Number(s.read_number || 1) === log.session.read_number &&
        !!s.session_date &&
        s.session_date > finishedOn,
    )
  )
    return fail("This reading pass has later sessions. Finish it from the latest one.");

  const raw = fields.rating.trim();
  const rating = raw ? Number(raw) : null;
  if (
    rating !== null &&
    (!Number.isFinite(rating) || rating < 0.25 || rating > 5 || !Number.isInteger(rating * 4))
  )
    return fail("Rating must be between 0.25 and 5 in quarter-star steps.");

  const time = zone && calculated ? calculated.time : null;
  return { ok: true, date: finishedOn, time, zone: time ? zone : null, rating };
}
