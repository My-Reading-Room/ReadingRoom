// Reading challenges between two friends. Nothing is stored about progress:
// standings are worked out from both readers' books each time.
//   books_per_year  first to finish `target` books in `year`, counting only
//                   finishes from the day the challenge started; a book
//                   counts once however often it's reread
//   same_book       first to finish the work after the challenge started,
//                   each in their own copy (any edition)

import { readingPasses } from "./reading-history";
import type { BookInput, IsoDate } from "./types";

export type ChallengeKind = "books_per_year" | "same_book";

export type ChallengeRow = {
  id: string;
  creator_id: string;
  opponent_id: string;
  kind: ChallengeKind;
  year: number | null;
  target: number | null;
  work_id: string | null;
  book_title: string | null;
  book_author: string | null;
  start_date: IsoDate;
  created_at: string;
  ended_at: string | null;
  ended_by: string | null;
};

export const TARGET_MAX = 500;

export type YearlySide = { kind: "books_per_year"; count: number; reachedOn: IsoDate | null };
export type BookSide = {
  kind: "same_book";
  inLibrary: boolean;
  /** Your copy's id, for linking to it. */
  bookId: string | null;
  /** 0–100, or null when the copy has no page count to measure against. */
  percent: number | null;
  finishedOn: IsoDate | null;
  /** Finished before the challenge started and not reread since. */
  finishedBefore: boolean;
};
export type Side = YearlySide | BookSide;

export type Standings = {
  me: Side;
  them: Side;
  /** "me", "them", "tie" once decided; null while it's open. */
  winner: "me" | "them" | "tie" | null;
  /** Decided, ended by a reader, or (yearly) past its year. */
  over: boolean;
};

type ChallengeBook = BookInput & { work_id?: string | null };

const finishDates = (book: BookInput, inYear?: number) =>
  readingPasses(book)
    .filter((p) => p.status === "finished")
    .map((p) => {
      const day = typeof p.finished_on === "string" ? p.finished_on : null;
      const year = Number(p.finished_year || day?.slice(0, 4));
      return { day, year };
    })
    .filter((f) => inYear === undefined || f.year === inYear);

/**
 * A reader's books finished in `year` on or after `startDate`, and the day
 * they reached `target`.
 */
export function yearlySide(
  books: ChallengeBook[],
  year: number,
  target: number,
  startDate: IsoDate,
): YearlySide {
  // Each book once, on its first qualifying finish. A year-only finish has no
  // day, so it can't be placed after the start and doesn't count.
  const days = books
    .map(
      (b) =>
        finishDates(b, year)
          .map((x) => x.day)
          .filter((d): d is string => Boolean(d) && d! >= startDate)
          .sort((x, y) => x.localeCompare(y))[0],
    )
    .filter((d): d is string => Boolean(d))
    .sort((a, b) => a.localeCompare(b));
  return {
    kind: "books_per_year",
    count: days.length,
    reachedOn: days.length >= target ? days[target - 1] : null,
  };
}

/** A reader's progress on the challenge's work, from their best copy of it. */
export function bookSide(books: ChallengeBook[], workId: string, startDate: IsoDate): BookSide {
  const copies = books.filter((b) => b.work_id === workId);
  if (!copies.length)
    return {
      kind: "same_book",
      inLibrary: false,
      bookId: null,
      percent: null,
      finishedOn: null,
      finishedBefore: false,
    };
  const sides = copies.map((b): BookSide => {
    const finishedOn =
      finishDates(b)
        .map((f) => f.day)
        .filter((d): d is string => Boolean(d) && d! >= startDate)
        .sort((x, y) => x.localeCompare(y))[0] ?? null;
    const pages = Number(b.page_count);
    const current = Number(b.current_page);
    const reading = b.status === "reading";
    const percent = finishedOn
      ? 100
      : reading && pages > 0 && Number.isFinite(current)
        ? Math.max(0, Math.min(99, Math.floor((current / pages) * 100)))
        : reading
          ? null
          : 0;
    return {
      kind: "same_book",
      inLibrary: true,
      bookId: b.id ?? null,
      percent,
      finishedOn,
      finishedBefore: !finishedOn && b.status === "finished",
    };
  });
  // The copy that's furthest along (a finish beats any progress).
  return sides.sort(
    (a, b) =>
      Number(Boolean(b.finishedOn)) - Number(Boolean(a.finishedOn)) ||
      (a.finishedOn ?? "").localeCompare(b.finishedOn ?? "") ||
      (b.percent ?? -1) - (a.percent ?? -1),
  )[0];
}

const firstOf = (a: IsoDate | null, b: IsoDate | null): Standings["winner"] =>
  a && b ? (a < b ? "me" : a > b ? "them" : "tie") : a ? "me" : b ? "them" : null;

/** Both readers' standings. `myBooks`/`theirBooks` are each reader's library rows. */
export function challengeStandings(
  c: ChallengeRow,
  myBooks: ChallengeBook[],
  theirBooks: ChallengeBook[],
  today: IsoDate,
): Standings {
  if (c.kind === "books_per_year") {
    const year = Number(c.year);
    const target = Number(c.target);
    const me = yearlySide(myBooks, year, target, c.start_date);
    const them = yearlySide(theirBooks, year, target, c.start_date);
    const winner = firstOf(me.reachedOn, them.reachedOn);
    return { me, them, winner, over: Boolean(winner || c.ended_at || today > `${year}-12-31`) };
  }
  const me = bookSide(myBooks, c.work_id!, c.start_date);
  const them = bookSide(theirBooks, c.work_id!, c.start_date);
  const winner = firstOf(me.finishedOn, them.finishedOn);
  return { me, them, winner, over: Boolean(winner || c.ended_at) };
}

export function challengeTitle(c: Pick<ChallengeRow, "kind" | "year" | "target" | "book_title">) {
  return c.kind === "books_per_year"
    ? `First to ${c.target} ${c.target === 1 ? "book" : "books"} in ${c.year}`
    : `Race to finish ${c.book_title || "the book"}`;
}

/** Validate the challenge form. */
export function parseChallenge(
  fields: { opponent: unknown; kind: unknown; year: unknown; target: unknown; book: unknown },
  thisYear: number,
):
  | { opponent: string; kind: "books_per_year"; year: number; target: number }
  | { opponent: string; kind: "same_book"; book: string }
  | { error: string } {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const opponent = typeof fields.opponent === "string" ? fields.opponent : "";
  if (!uuid.test(opponent)) return { error: "Choose a friend to challenge." };
  if (fields.kind === "books_per_year") {
    const year = Number(fields.year);
    if (year !== thisYear && year !== thisYear + 1) return { error: "Choose this year or next." };
    const target = Number(fields.target);
    if (!Number.isInteger(target) || target < 1 || target > TARGET_MAX)
      return { error: `Choose a target from 1 to ${TARGET_MAX} books.` };
    return { opponent, kind: "books_per_year", year, target };
  }
  if (fields.kind === "same_book") {
    const book = typeof fields.book === "string" ? fields.book : "";
    if (!uuid.test(book)) return { error: "Choose a book from your library." };
    return { opponent, kind: "same_book", book };
  }
  return { error: "Choose a kind of challenge." };
}
