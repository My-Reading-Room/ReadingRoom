// The annual Replay's friend cards: a side-by-side comparison, fair awards and the closest match.
import { test } from "vitest";
import assert from "node:assert/strict";

import { replayCircle } from "@/lib/replay-circle";
import type { BookInput, SessionInput } from "@/lib/types";

const TODAY = "2026-12-30";
const profile = (id: string) => ({ id, tracking_start_date: "2026-01-01" });
const book = (user_id: string, title: string, more: Partial<BookInput> = {}): BookInput => ({
  id: `${user_id}-${title}`,
  user_id,
  title,
  author: "Writer",
  genres: ["Fantasy"],
  status: "finished",
  finished_on: "2026-06-10",
  page_count: 300,
  rating: 4,
  ...more,
});
const read = (user_id: string, title: string, day: string, minutes: number, start = "08:00") =>
  ({
    user_id,
    user_book_id: `${user_id}-${title}`,
    session_date: day,
    duration_minutes: minutes,
    pages_read: minutes / 2,
    start_local_time: start,
    activity_mode: "reading",
  }) as SessionInput;
const circle = (
  books: BookInput[],
  sessions: SessionInput[] = [],
  friends = [
    { id: "maya", name: "Maya" },
    { id: "sam", name: "Sam" },
  ],
) =>
  replayCircle({
    me: "me",
    friends,
    profiles: ["me", "maya", "sam"].map(profile),
    books,
    sessions,
    year: 2026,
    today: TODAY,
  });
const award = (c: ReturnType<typeof circle>, label: string) =>
  c!.awards.find((a) => a.label === label);

test("no cards without a friend who read that year, or without the reader's own year", () => {
  assert.equal(circle([book("me", "A")], [], []), null);
  assert.equal(circle([book("me", "A")]), null);
  assert.equal(circle([book("me", "A"), book("maya", "B", { finished_on: "2025-02-01" })]), null);
  assert.equal(circle([book("maya", "B")]), null);
});

test("each reader keeps their own numbers, the reader first, and quiet friends aren't listed", () => {
  const c = circle(
    [book("me", "A"), book("maya", "A"), book("maya", "B", { genres: ["fantasy"] })],
    [read("maya", "A", "2026-05-01", 90)],
  )!;
  assert.deepEqual(c.friends, ["Maya"]);
  assert.deepEqual(c.readers, [
    { name: "You", books: 1, minutes: null, pages: null, genre: "Fantasy" },
    { name: "Maya", books: 2, minutes: 90, pages: 45, genre: "Fantasy" },
  ]);
  // Friends are listed by name, not by who read most.
  const three = circle([book("me", "A"), book("sam", "A"), book("sam", "B"), book("maya", "A")])!;
  assert.deepEqual(
    three.readers.map((r) => r.name),
    ["You", "Maya", "Sam"],
  );
});

test("awards name the leader, share ties, and need two readers with data", () => {
  const books = [
    book("me", "A"),
    book("me", "B", { page_count: 900 }),
    book("maya", "A"),
    book("maya", "C"),
    book("sam", "A"),
  ];
  const c = circle(books, [read("me", "A", "2026-03-01", 60)]);
  assert.deepEqual(award(c, "Most books"), {
    label: "Most books",
    who: "You and Maya",
    value: "2 books",
  });
  assert.equal(award(c, "Longest book finished")!.value, "B, 900 pages");
  // Only one reader logged time, so there is nobody to compare with.
  assert.equal(award(c, "Most time reading"), undefined);
  // Everyone read one genre: a tie between all is no award.
  assert.equal(award(c, "Most genres explored"), undefined);
});

test("speed, time of day and ratings wait for enough data", () => {
  const books = [book("me", "A"), book("maya", "A")];
  const rows = (minutes: number) => [
    read("me", "A", "2026-03-01", minutes, "22:00"),
    { ...read("maya", "A", "2026-03-01", minutes, "07:00"), pages_read: minutes },
  ];
  const short = circle(books, rows(299));
  const long = circle(books, rows(300));
  for (const label of ["Fastest reader", "Early bird", "Night owl"])
    assert.equal(award(short, label), undefined, label);
  assert.deepEqual(award(long, "Fastest reader")!.who, "Maya");
  assert.equal(award(long, "Most generous rater"), undefined);
  const rated = (id: string, rating: number, n: number) =>
    Array.from({ length: n }, (_, i) => book(id, `${id}${i}`, { rating }));
  const raters = circle([...rated("me", 3, 5), ...rated("maya", 4.5, 5), ...rated("sam", 1, 4)]);
  assert.equal(award(raters, "Most generous rater")!.who, "Maya");
  assert.equal(award(raters, "Toughest rater")!.who, "You");
});

test("listening never makes someone the fastest reader", () => {
  const c = circle(
    [book("me", "A"), book("maya", "A")],
    [
      read("me", "A", "2026-03-01", 400),
      { ...read("maya", "A", "2026-03-01", 400), pages_read: 900, activity_mode: "audiobook" },
    ],
  );
  assert.equal(award(c, "Fastest reader"), undefined);
});

test("the closest match shares ratings; its books show agreement and the widest gap", () => {
  const c = circle([
    book("me", "A", { rating: 5 }),
    book("me", "B", { rating: 2 }),
    book("me", "C", { rating: null }),
    // A finish from an earlier year still counts as shared.
    book("maya", "A", { rating: 5, finished_on: "2024-01-01" }),
    book("maya", "B", { rating: 4.5 }),
    book("maya", "C"),
    book("maya", "D", { status: "tbr", finished_on: null }),
    book("sam", "Z"),
  ])!;
  const m = c.match!;
  assert.deepEqual([m.name, m.shared, m.rated, m.agreed], ["Maya", 3, 2, 1]);
  assert.deepEqual(
    m.books.map((b) => [b.title, b.label]),
    [
      ["A", "Agreed most"],
      ["B", "Agreed least"],
      ["C", null],
    ],
  );
  assert.deepEqual(m.rows[0], { label: "Books finished", mine: "3", theirs: "2" });
  assert.ok(!m.rows.some((r) => r.label === "Reading time"));
});
