import type { SessionInput } from "./types";

export const PERCENT_INPUT = /^\d+(?:\.\d{1,2})?$/;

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
  const progressBasisPoints = Math.round(end * 100) - Math.round(start * 100);
  return Math.round((progressBasisPoints * pageCount) / 10_000);
}

export function percentNeighbors(
  sessions: SessionInput[],
  context: {
    bookId: string;
    date: string;
    pass: number;
    revision?: string | null;
    editing?: SessionInput;
  },
): { previous: number | null; next: number | null } {
  const { bookId, date, pass, revision, editing } = context;
  if (!revision) return { previous: null, next: null };

  const order = (s: SessionInput) => `${s.session_date}|${s.created_at}|${s.id}`;
  const current = editing ? order({ ...editing, session_date: date }) : `${date}|~`;
  const sameHistory = sessions
    .filter(
      (s) =>
        (!editing || s.id !== editing.id) &&
        s.log_type === "percent" &&
        s.user_book_id === bookId &&
        Number(s.read_number) === pass &&
        s.progress_edition_revision === revision,
    )
    .sort((a, b) => (order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : 0));
  const previous = sameHistory.findLast((s) => order(s) < current)?.progress_end_percent;
  const next = sameHistory.find((s) => order(s) > current)?.progress_start_percent;
  return {
    previous: previous == null ? null : Number(previous),
    next: next == null ? null : Number(next),
  };
}
