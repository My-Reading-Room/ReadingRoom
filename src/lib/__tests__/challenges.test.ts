import { describe, expect, test } from "vitest";

import {
  bookSide,
  challengeStandings,
  challengeTitle,
  parseChallenge,
  yearlySide,
  type ChallengeRow,
} from "@/lib/challenges";

const WORK = "eeeeeeee-0000-4000-8000-000000000001";
const OTHER = "eeeeeeee-0000-4000-8000-000000000002";
const FRIEND = "bbbbbbbb-0000-4000-8000-000000000002";

const finished = (id: string, finished_on: string, extra = {}) => ({
  id,
  status: "finished",
  started_on: "2026-01-01",
  finished_on,
  ...extra,
});

const yearly: ChallengeRow = {
  id: "c1",
  creator_id: "me",
  opponent_id: FRIEND,
  kind: "books_per_year",
  year: 2026,
  target: 2,
  work_id: null,
  book_title: null,
  book_author: null,
  start_date: "2026-06-01",
  created_at: "2026-06-01T00:00:00Z",
  ended_at: null,
  ended_by: null,
};
const race: ChallengeRow = {
  ...yearly,
  kind: "same_book",
  year: null,
  target: null,
  work_id: WORK,
  book_title: "Dune",
};

describe("yearlySide", () => {
  test("counts each book once, on its first finish in the year", () => {
    const reread = {
      id: "b1",
      status: "finished",
      read_history: [
        { number: 1, status: "finished", started_on: "2026-01-01", finished_on: "2026-02-01" },
        { number: 2, status: "finished", started_on: "2026-05-01", finished_on: "2026-06-01" },
      ],
    };
    const side = yearlySide([reread, finished("b2", "2026-03-10")], 2026, 2, "2026-01-01");
    expect(side).toEqual({ kind: "books_per_year", count: 2, reachedOn: "2026-03-10" });
  });
  test("finishes from other years don't count, and the target can be unmet", () => {
    expect(yearlySide([finished("b1", "2025-12-31")], 2026, 1, "2025-12-01")).toMatchObject({
      count: 0,
      reachedOn: null,
    });
  });
  test("only finishes from the challenge's start count; a reread after it does", () => {
    const before = finished("b1", "2026-05-31");
    const startDay = finished("b2", "2026-06-01");
    const reread = {
      id: "b3",
      status: "finished",
      read_history: [
        { number: 1, status: "finished", started_on: "2026-01-01", finished_on: "2026-02-01" },
        { number: 2, status: "finished", started_on: "2026-06-02", finished_on: "2026-06-20" },
      ],
    };
    expect(yearlySide([before, startDay, reread], 2026, 2, "2026-06-01")).toEqual({
      kind: "books_per_year",
      count: 2,
      reachedOn: "2026-06-20",
    });
  });
  test("a year-only finish can't be placed after the start, so it doesn't count", () => {
    const yearOnly = {
      id: "b1",
      status: "finished",
      read_history: [{ number: 1, status: "finished", finished_on: null, finished_year: 2026 }],
    };
    expect(yearlySide([yearOnly], 2026, 1, "2026-06-01").count).toBe(0);
  });
});

describe("bookSide", () => {
  test("not in your library", () => {
    expect(bookSide([{ id: "b1", work_id: OTHER }], WORK, "2026-06-01")).toMatchObject({
      inLibrary: false,
      percent: null,
    });
  });
  test("progress is a percentage of your own copy, capped below 100 until finished", () => {
    const copy = { id: "b1", work_id: WORK, status: "reading", page_count: 400, current_page: 399 };
    expect(bookSide([copy], WORK, "2026-06-01")).toMatchObject({ percent: 99, bookId: "b1" });
  });
  test("a finish before the challenge started doesn't count until a reread", () => {
    const copy = finished("b1", "2026-05-01", { work_id: WORK });
    expect(bookSide([copy], WORK, "2026-06-01")).toMatchObject({
      finishedOn: null,
      finishedBefore: true,
      percent: 0,
    });
  });
  test("any edition counts, and the furthest copy wins", () => {
    const tbr = { id: "b1", work_id: WORK, status: "tbr" };
    const done = finished("b2", "2026-06-03", { work_id: WORK });
    expect(bookSide([tbr, done], WORK, "2026-06-01")).toMatchObject({
      bookId: "b2",
      percent: 100,
      finishedOn: "2026-06-03",
    });
  });
});

describe("challengeStandings", () => {
  test("first to the target wins; it's over once decided", () => {
    const mine = [finished("m1", "2026-06-02"), finished("m2", "2026-06-04")];
    const theirs = [finished("t1", "2026-06-01"), finished("t2", "2026-06-03")];
    expect(challengeStandings(yearly, mine, theirs, "2026-07-01")).toMatchObject({
      winner: "them",
      over: true,
    });
  });
  test("open while nobody has reached it; over after the year with no winner", () => {
    expect(challengeStandings(yearly, [], [], "2026-07-01")).toMatchObject({
      winner: null,
      over: false,
    });
    expect(challengeStandings(yearly, [], [], "2027-01-01")).toMatchObject({
      winner: null,
      over: true,
    });
  });
  test("same book: earliest finish wins; same day is a tie", () => {
    const mine = [finished("m1", "2026-06-05", { work_id: WORK })];
    const theirs = [finished("t1", "2026-06-05", { work_id: WORK })];
    expect(challengeStandings(race, mine, theirs, "2026-07-01").winner).toBe("tie");
  });
  test("ending it makes it over", () => {
    expect(
      challengeStandings({ ...race, ended_at: "x", ended_by: FRIEND }, [], [], "2026-07-01").over,
    ).toBe(true);
  });
});

describe("parseChallenge and titles", () => {
  const base = { opponent: FRIEND, year: "2026", target: "10", book: undefined };
  test("yearly: this year or next, 1 to 500", () => {
    expect(parseChallenge({ ...base, kind: "books_per_year" }, 2026)).toEqual({
      opponent: FRIEND,
      kind: "books_per_year",
      year: 2026,
      target: 10,
    });
    expect(parseChallenge({ ...base, kind: "books_per_year", year: "2025" }, 2026)).toHaveProperty(
      "error",
    );
    expect(parseChallenge({ ...base, kind: "books_per_year", target: "0" }, 2026)).toHaveProperty(
      "error",
    );
  });
  test("same book needs a book; a friend is always required", () => {
    expect(parseChallenge({ ...base, kind: "same_book" }, 2026)).toHaveProperty("error");
    expect(parseChallenge({ ...base, kind: "same_book", book: WORK }, 2026)).toMatchObject({
      book: WORK,
    });
    expect(parseChallenge({ ...base, opponent: "x", kind: "books_per_year" }, 2026)).toHaveProperty(
      "error",
    );
  });
  test("titles", () => {
    expect(challengeTitle(yearly)).toBe("First to 2 books in 2026");
    expect(challengeTitle(race)).toBe("Race to finish Dune");
  });
});
