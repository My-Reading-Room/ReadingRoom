// The annual Replay's extra numbers: ties, hidden lines and the goal it is measured against.
import { test } from "vitest";
import assert from "node:assert/strict";

import { replayHighlights, waitText } from "@/lib/replay-highlights";
import { buildReadingReplay, replayYearPeriod, replayYears } from "@/lib/reading-replay";

const TODAY = "2026-12-30";
const book = (id, props = {}) => ({
  id,
  title: `Title ${id}`,
  author: `Author ${id}`,
  genres: ["Fiction"],
  status: "finished",
  ...props,
});
const session = (id, date, minutes, pages, props = {}) => ({
  user_book_id: id,
  session_date: date,
  duration_minutes: minutes,
  pages_read: pages,
  activity_mode: "reading",
  ...props,
});
const build = (
  books,
  sessions = [],
  {
    today = TODAY,
    year = 2026,
    ...extra
  }: { today?: string; year?: number; yearGoal?: number; trackingStart?: string } = {},
) => {
  const recap = buildReadingReplay({
    books,
    sessions,
    today,
    period: replayYearPeriod(year, today),
    ...extra,
  });
  return { recap, h: replayHighlights(recap, books, sessions) };
};
const ids = (x) => x.books.map((b) => b.id);

test("the annual books goal is part of a year's Replay, and only when one is saved", () => {
  const books = [book("a", { finished_on: "2026-02-01" })];
  assert.deepEqual(build(books, [], { yearGoal: 12 }).recap.challenge, { target: 12, done: 1 });
  assert.equal(build(books).recap.challenge, null);
});

test("a year joins on December 10, then stays for good", () => {
  assert.deepEqual(replayYears("2026-12-09"), []);
  assert.deepEqual(replayYears("2026-12-10"), [2026]);
  assert.deepEqual(replayYears("2027-01-01"), [2026]);
  assert.deepEqual(replayYears("2027-12-09"), [2026]);
  assert.deepEqual(replayYears("2027-12-10"), [2027, 2026]);
  assert.deepEqual(replayYears("2030-06-01"), [2029, 2028, 2027, 2026]);
});

test("a finished year is locked to its own dates", () => {
  const books = [
    book("a", { finished_on: "2026-12-31" }),
    book("b", { finished_on: "2027-01-01" }),
  ];
  const sessions = [session("a", "2026-12-31", 30, 20), session("b", "2027-01-01", 500, 400)];
  for (const today of ["2027-01-01", "2028-07-04"]) {
    const { recap } = build(books, sessions, { today, trackingStart: "2026-01-01" });
    assert.equal(recap.period.visibleEnd, "2026-12-31");
    assert.equal(recap.period.full, true);
    assert.equal(recap.minutes, 30);
    assert.equal(recap.finished.length, 1);
    assert.equal(recap.goal!.days, 365);
  }
  assert.equal(replayYearPeriod(2026, TODAY).visibleEnd, TODAY);
});

test("first and last come from dated finishes only", () => {
  const { h } = build([
    book("a", { finished_on: "2026-05-01" }),
    book("b", { finished_on: "2026-01-09" }),
    book("c", { read_history: [{ number: 1, status: "finished", finished_year: 2026 }] }),
  ]);
  assert.deepEqual([h.first!.book.id, h.first!.date], ["b", "2026-01-09"]);
  assert.equal(h.last!.book.id, "a");
  assert.equal(build([book("a", { finished_on: "2026-05-01" })]).h.last, null);
});

test("record days: ties are counted, and a single book or session a day is not a record", () => {
  const books = [book("a"), book("b")];
  const { h } = build(books, [
    session("a", "2026-03-01", 30, 50), // Sunday
    session("b", "2026-03-01", 10, null),
    session("a", "2026-03-04", 60, 20), // Wednesday
    session("a", "2026-03-05", 20, 5),
    session("a", "2026-03-05", 5, 5),
  ]);
  assert.deepEqual(h.days.minutes, { date: "2026-03-04", value: 60, others: 0 });
  assert.deepEqual(h.days.pages, { date: "2026-03-01", value: 50, others: 0 });
  assert.deepEqual(h.days.sessions, { date: "2026-03-01", value: 2, others: 1 });
  assert.deepEqual(h.days.books, { date: "2026-03-01", value: 2, others: 0 });
  assert.equal(h.days.weekday!.name, "Wed");
  const single = build(books, [session("a", "2026-03-01", 30, null)]).h.days;
  assert.deepEqual([single.sessions, single.books, single.pages], [null, null, null]);
});

test("lengths and ratings skip missing values, group ties and hide a meaningless lowest", () => {
  const done = { finished_on: "2026-04-01" };
  const { h } = build([
    book("a", { ...done, page_count: 100, rating: 5 }),
    book("b", { ...done, page_count: 400, rating: 5 }),
    book("c", { ...done, page_count: null, rating: 2.5 }),
    book("d", { ...done, page_count: 400, rating: null }),
  ]);
  assert.deepEqual([h.shortest!.value, ids(h.shortest)], [100, ["a"]]);
  assert.deepEqual([h.longest!.value, ids(h.longest)], [400, ["b", "d"]]);
  assert.equal(h.averageLength, 300);
  assert.deepEqual(ids(h.highestRated), ["a", "b"]);
  assert.deepEqual(ids(h.lowestRated), ["c"]);
  const same = build([book("a", { ...done, rating: 4 }), book("b", { ...done, rating: 4 })]).h;
  assert.equal(same.highestRated!.books.length, 2);
  assert.equal(same.lowestRated, null);
  assert.equal(same.shortest, null);
});

test("fastest and slowest need an hour of measured reading; listening is left out", () => {
  const done = { finished_on: "2026-04-01" };
  const { h } = build(
    ["a", "b", "c", "d"].map((id) => book(id, done)),
    [
      session("a", "2026-03-01", 60, 60),
      session("b", "2026-03-02", 120, 60),
      session("c", "2026-03-03", 59, 500),
      session("d", "2026-03-04", 600, 900, { activity_mode: "audiobook" }),
    ],
  );
  assert.deepEqual([h.fastest!.value, ids(h.fastest)], [60, ["a"]]);
  assert.deepEqual([h.slowest!.value, ids(h.slowest)], [30, ["b"]]);
});

test("genres carry the average rating of the year's finished books in them", () => {
  const { h } = build(
    [
      book("a", { finished_on: "2026-04-01", rating: 4 }),
      book("b", { finished_on: "2026-04-02", rating: 3 }),
      book("c", { finished_on: "2025-04-02", rating: 1 }),
      book("d", { status: "reading", genres: ["Horror"], rating: 5 }),
    ],
    [session("a", "2026-03-01", 60, 60), session("d", "2026-03-01", 30, 60)],
  );
  assert.deepEqual(
    h.genres.map((g) => [g.genre, g.averageRating]),
    [
      ["Fiction", 3.5],
      ["Horror", null],
    ],
  );
});

test("new authors need earlier reading to compare with", () => {
  const now = { finished_on: "2026-04-01" };
  const alone = build([book("a", now)]).h;
  assert.equal(alone.newAuthors, null);
  const { h } = build([
    book("a", { ...now, author: "New Name" }),
    book("b", { ...now, author: "Old  friend" }),
    book("c", { finished_on: "2020-01-01", author: "Old Friend" }),
  ]);
  assert.deepEqual(h.newAuthors, ["New Name"]);
});

test("rereads count books read again this year", () => {
  const { h } = build([
    book("a", {
      read_history: [
        { number: 1, status: "finished", finished_on: "2020-01-01" },
        { number: 2, status: "finished", finished_on: "2026-06-01" },
      ],
    }),
    book("b", { finished_on: "2026-06-01" }),
  ]);
  assert.deepEqual(
    h.rereads.map((b) => b.id),
    ["a"],
  );
});

test("a series is finished only with a known total and every book read, the last this year", () => {
  const part = (id, n, finished_on, total: number | null = 2, name = "Saga") =>
    book(id, { series_name: name, series_number: n, series_total: total, finished_on });
  const series = (books) => build(books).h.series;
  assert.deepEqual(series([part("a", 1, "2024-01-01"), part("b", 2, "2026-01-01")]), [
    { name: "Saga", total: 2 },
  ]);
  assert.deepEqual(series([part("a", 1, "2024-01-01"), part("b", 2, "2025-01-01")]), []);
  assert.deepEqual(series([part("a", 1, "2024-01-01", 3), part("b", 2, "2026-01-01", 3)]), []);
  assert.deepEqual(
    series([part("a", 1, "2024-01-01", null), part("b", 2, "2026-01-01", null)]),
    [],
  );
});

test("the longest wait never uses the day a book was imported", () => {
  const started = { status: "reading", started_on: "2026-06-01" };
  const { h } = build([
    book("a", { ...started, created_at: "2010-01-01T00:00:00Z" }),
    book("b", { ...started, tbr_added_on: "2026-05-01" }),
    book("c", { ...started, goodreads_added_on: "2024-06-01" }),
    book("d", { status: "reading", started_on: "2025-06-01", tbr_added_on: "2015-01-01" }),
  ]);
  assert.equal(h.longestWait!.book.id, "c");
  assert.equal(h.longestWait!.days, 730);
  assert.equal(h.longestWait!.approximate, true);
  assert.equal(build([book("a", { ...started, created_at: "2010-01-01" })]).h.longestWait, null);
});

test("waits read naturally", () => {
  assert.deepEqual([1, 59, 60, 400, 730, 1200].map(waitText), [
    "1 day",
    "59 days",
    "2 months",
    "13 months",
    "2 years",
    "3 years",
  ]);
});
