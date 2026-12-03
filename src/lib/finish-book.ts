/** One-step session completion validation. No side effects; the database owns the transaction. */
import { currentReadNumber, finishTimeZone, readingPasses } from "./reading-history";
import { finishFromLoggedSession } from "./session-completion-time";
import type { SessionLogPlan } from "./session-log";
import type { BookInput, SessionInput } from "./types";

export type FinishBookFields = {
  finishedZone: string;
  rating: string;
  review: string;
  visibility: string;
  spoiler: boolean;
};
export type FinishBookPlan =
  | {
      ok: true;
      date: string;
      time: string | null;
      zone: string | null;
      rating: number | null;
      review: string | null;
      publishReview: boolean;
      spoiler: boolean;
    }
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
    return fail("Start a new reread before completing a book that is already finished or DNF.");
  const passes = readingPasses(book);
  if (passes.length && passes.at(-1)?.status !== "reading")
    return fail("This reading pass has already ended. Refresh the book before finishing.");
  if (log.session.read_number !== currentReadNumber(book))
    return fail("You can finish only your current reading pass, not a historical reread.");
  // The session's own start clock + duration determines the finish. The date
  // is never independently entered; for historical logs without a trustworthy
  // start time, preserve date-only completion rather than inventing an hour.
  const zone = finishTimeZone(fields.finishedZone);
  const calculated = finishFromLoggedSession({
    date: log.session.session_date,
    startTime: log.session.start_local_time,
    minutes: log.session.duration_minutes,
    timeZone: zone,
  });
  const completedOn = calculated?.date ?? log.session.session_date;
  if (!isCalendarDay(completedOn) || completedOn > today)
    return fail("Session timing ends after today. Review the start time or minutes before finishing.");
  if (book.started_on && completedOn < book.started_on)
    return fail("Completion cannot precede the reading pass start date.");
  if (sessions.some((s) => Number(s.read_number || 1) === log.session.read_number &&
      !!s.session_date && s.session_date > completedOn))
    return fail("This pass has later reading sessions. Choose a later completion date.");
  const time = zone && calculated ? calculated.time : null;
  // Unknown device zone, ambiguous DST transition, and historical date-only
  // sessions deliberately remain time-unknown in the activity timeline.
  const raw = fields.rating.trim();
  const rating = raw ? Number(raw) : null;
  if (rating !== null && (!Number.isFinite(rating) || rating < 0.25 || rating > 5 ||
      !Number.isInteger(rating * 4)))
    return fail("Rating must be between 0.25 and 5 in quarter-star steps.");
  const review = fields.review.trim();
  if (review.length > 8000) return fail("Reviews cannot exceed 8,000 characters.");
  if (!(["private", "friends"] as string[]).includes(fields.visibility))
    return fail("Choose whether to keep your review private or publish it to permitted friends.");
  return {
    ok: true,
    date: completedOn,
    time,
    zone: time ? zone : null,
    rating,
    review: review || null,
    publishReview: !!review && fields.visibility === "friends",
    spoiler: !!review && fields.spoiler,
  };
}
