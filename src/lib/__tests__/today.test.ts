import { test } from "vitest";
import assert from "node:assert/strict";

import type { TimeOfDayId } from "@/lib/reading-habits";
import {
  booksYearLines,
  currentBooks,
  friendUpdateLines,
  hoursLeft,
  hoursLeftText,
  numberInWords,
  shortDuration,
  todayHeadline,
  weekStack,
} from "@/lib/today";

const book = (id: string, over: object = {}) => ({
  id,
  title: id,
  status: "reading",
  page_count: 600,
  current_page: 100,
  shelf_order: 0,
  ...over,
});

test("numbers read as words up to ninety-nine", () => {
  assert.equal(numberInWords(30), "thirty");
  assert.equal(numberInWords(12), "twelve");
  assert.equal(numberInWords(45), "forty-five");
  assert.equal(numberInWords(120), "120");
});

test("goal met", () => {
  assert.deepEqual(
    todayHeadline({ minutesToday: 34, target: 30, bookTitle: "Dune", part: "night" }),
    {
      kind: "met",
      text: "You made today’s thirty minutes.",
    },
  );
});

test("goal met wins even without a current book", () => {
  assert.equal(
    todayHeadline({ minutesToday: 30, target: 30, bookTitle: null, part: "night" }).kind,
    "met",
  );
});

test("nothing read today", () => {
  assert.deepEqual(
    todayHeadline({ minutesToday: 0, target: 30, bookTitle: "Dune", part: "night" }),
    {
      kind: "nothing",
      before: "Thirty minutes with ",
      title: "Dune",
      after: " tonight?",
    },
  );
});

test("partway to the goal", () => {
  assert.deepEqual(
    todayHeadline({ minutesToday: 18, target: 30, bookTitle: "Dune", part: "night" }),
    {
      kind: "partial",
      before: "Twelve more minutes with ",
      title: "Dune",
      after: " tonight?",
    },
  );
  const one = todayHeadline({ minutesToday: 29, target: 30, bookTitle: "Dune", part: "night" });
  assert.ok(one.kind === "partial" && one.before === "One more minute with ");
});

test("no current book", () => {
  assert.deepEqual(todayHeadline({ minutesToday: 0, target: 30, bookTitle: null, part: "night" }), {
    kind: "none",
    text: "What will you read next?",
  });
});

test("the headline follows the time of day", () => {
  const after = (part: TimeOfDayId) => {
    const h = todayHeadline({ minutesToday: 0, target: 30, bookTitle: "Dune", part });
    return h.kind === "nothing" && h.after;
  };
  assert.equal(after("morning"), " this morning?");
  assert.equal(after("midday"), " today?");
  assert.equal(after("afternoon"), " this afternoon?");
  assert.equal(after("evening"), " this evening?");
  assert.equal(after("night"), " tonight?");
});

test("no measured speed hides hours left", () => {
  const b = book("dune");
  assert.equal(hoursLeft(b, []), null);
  // Time-only and percentage sessions are not measured page speed.
  const unmeasured = [
    { user_book_id: "dune", session_date: "2026-12-01", duration_minutes: 30 },
    {
      user_book_id: "dune",
      session_date: "2026-12-02",
      duration_minutes: 30,
      pages_read: 20,
      log_type: "percent",
    },
  ];
  assert.equal(hoursLeft(b, unmeasured), null);
  assert.equal(hoursLeft(book("x", { page_count: null }), unmeasured), null);
});

test("hours left uses this book's measured pages an hour", () => {
  const sessions = [
    { user_book_id: "dune", session_date: "2026-12-01", duration_minutes: 60, pages_read: 40 },
    { user_book_id: "other", session_date: "2026-12-01", duration_minutes: 60, pages_read: 400 },
  ];
  assert.equal(hoursLeft(book("dune"), sessions), 500 / 40);
  assert.equal(hoursLeftText(12.5), "About 13 hours left at your pace");
  assert.equal(hoursLeftText(0.25), "About 15 minutes left at your pace");
  assert.equal(hoursLeftText(1.2), "About 1 hour left at your pace");
});

test("current book is the most recently logged one being read", () => {
  const books = [
    book("a", { shelf_order: 1 }),
    book("b", { shelf_order: 2 }),
    book("c", { status: "tbr" }),
  ];
  const sessions = [
    { user_book_id: "a", session_date: "2026-12-01" },
    { user_book_id: "b", session_date: "2026-12-20" },
  ];
  assert.deepEqual(
    currentBooks(books, sessions).map((b) => b.id),
    ["b", "a"],
  );
  assert.deepEqual(
    currentBooks(books, []).map((b) => b.id),
    ["a", "b"],
  );
});

test("week stack groups this week's minutes by day and book", () => {
  const sessions = [
    { user_book_id: "dune", session_date: "2026-12-27", duration_minutes: 20, pages_read: 10 },
    { user_book_id: "dune", session_date: "2026-12-28", duration_minutes: 30, pages_read: 15 },
    { user_book_id: "phm", session_date: "2026-12-28", duration_minutes: 10 },
    { user_book_id: "dune", session_date: "2026-12-20", duration_minutes: 99 }, // last week
    { user_book_id: "dune", session_date: "2026-12-30", duration_minutes: 99 }, // future
  ];
  const week = weekStack(sessions, "2026-12-28", null);
  assert.equal(week.days.length, 7);
  assert.equal(week.days[0].label, "Sun");
  assert.deepEqual(week.bookOrder, ["dune", "phm"]);
  assert.equal(week.minutes, 60);
  assert.equal(week.pages, 25);
  const monday = week.days[1];
  assert.ok(monday.isToday && monday.minutes === 40);
  assert.deepEqual(monday.segments, [
    { bookId: "dune", minutes: 30 },
    { bookId: "phm", minutes: 10 },
  ]);
  assert.ok(week.days[3].future);
});

test("week stack respects the tracking start", () => {
  const sessions = [
    { user_book_id: "dune", session_date: "2026-12-27", duration_minutes: 20 },
    { user_book_id: "dune", session_date: "2026-12-28", duration_minutes: 30 },
  ];
  assert.equal(weekStack(sessions, "2026-12-28", "2026-12-28").minutes, 30);
});

test("durations, yearly goal and friend wording", () => {
  assert.equal(shortDuration(178), "2h 58m");
  assert.equal(shortDuration(45), "45m");
  assert.deepEqual(booksYearLines(4, 6), {
    title: "Four of six books this year",
    note: "Two more and you have made your goal.",
  });
  assert.equal(booksYearLines(6, 6).note, "You have made your goal.");
  assert.deepEqual(
    friendUpdateLines(
      {
        readerName: "Maya",
        kind: "finished",
        title: "The Hobbit",
        date: "2026-12-27",
        rating: 4.5,
      },
      "2026-12-28",
    ),
    { line: "Maya finished The Hobbit!", when: "Yesterday, rated 4.5 of 5" },
  );
  assert.equal(
    friendUpdateLines(
      { readerName: "Sam", kind: "session", title: "Emma", date: "2026-12-28", minutes: 25 },
      "2026-12-28",
    ).when,
    "Today, for 25m",
  );
});
