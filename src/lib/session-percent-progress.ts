// Percentage sessions (Cy's Batch 08, slice 2b): progress as a share of this
// edition, with pages estimated from its page count. Pure: no I/O.
import type { SessionInput } from "./types";

/** Up to two decimal places, as the database stores them. */
export const PERCENT_INPUT = /^\d+(?:\.\d{1,2})?$/;

/** Estimated pages for a percentage range, matching reading_sessions.estimated_pages. */
export function estimatePercentPages(
  start: number,
  end: number,
  editionPageCount: number | string | null | undefined,
): number | null {
  const pageCount = Number(editionPageCount);
  if (
    !Number.isSafeInteger(pageCount) ||
    pageCount <= 0 ||
    !Number.isFinite(start) ||
    !(start >= 0 && end <= 100 && end > start)
  ) {
    return null;
  }
  const basisPoints = Math.round(end * 100) - Math.round(start * 100);
  return Math.round((basisPoints * pageCount) / 10_000);
}

/**
 * The percentage logs either side of a new (or edited) one, within the same
 * book, reading pass and edition: a new range must fit between them.
 */
export function percentNeighbors(
  sessions: SessionInput[],
  context: {
    bookId: string;
    date: string;
    pass: number;
    editionId?: string | null;
    editing?: SessionInput;
  },
): { previous: number | null; next: number | null } {
  const { bookId, date, pass, editionId, editing } = context;
  if (!editionId) return { previous: null, next: null };
  const order = (s: SessionInput) => `${s.session_date}|${s.created_at}|${s.id}`;
  const current = editing ? order({ ...editing, session_date: date }) : `${date}|~`;
  const sameHistory = sessions
    .filter(
      (s) =>
        (!editing || s.id !== editing.id) &&
        s.log_type === "percent" &&
        s.user_book_id === bookId &&
        Number(s.read_number) === pass &&
        s.edition_id === editionId,
    )
    .sort((a, b) => (order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : 0));
  const previous = sameHistory.findLast((s) => order(s) < current)?.progress_end_percent;
  const next = sameHistory.find((s) => order(s) > current)?.progress_start_percent;
  return {
    previous: previous == null ? null : Number(previous),
    next: next == null ? null : Number(next),
  };
}
