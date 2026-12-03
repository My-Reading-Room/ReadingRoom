import { expect, test } from "vitest";

import { bookModeByBook } from "@/lib/book-mode-by-book";
import type { ReadingSession, UserBook } from "@/lib/types";

const books = [
  { id: "a", title: "Alpha", author: "A" },
  { id: "b", title: "Beta", author: "B" },
  { id: "c", title: "Charlie", author: "C" },
] as UserBook[];

const sessions = [
  { user_book_id: "a", session_date: "2026-11-20", duration_minutes: 60, activity_mode: "reading", read_number: 1 },
  { user_book_id: "a", session_date: "2026-12-02", duration_minutes: 30, activity_mode: "audiobook", read_number: 2 },
  { user_book_id: "a", session_date: "2026-12-02", duration_minutes: 30, activity_mode: "read_listen", read_number: 2 },
  { user_book_id: "b", session_date: "2026-12-02", duration_minutes: null, activity_mode: "reading" },
  { user_book_id: "orphan", session_date: "2026-12-02", duration_minutes: 15, activity_mode: "reading" },
] as ReadingSession[];

test("lifetime gallery includes every book with saved sessions, including untimed, and no unlogged books", () => {
  const rows = bookModeByBook(books, sessions);
  expect(rows.map((r) => r.book.id)).toEqual(["a", "b"]);
  expect(rows[0].totalMinutes).toBe(120);
  expect(rows[0].timedSessions).toBe(3);
  expect(rows[0].buckets.map((b) => b.percent)).toEqual([50, 25, 25]);
  expect(rows[1]).toMatchObject({ sessionCount: 1, totalMinutes: 0, timedSessions: 0 });
});

test("period gallery counts only sessions passed for the reporting window", () => {
  const inPeriod = sessions.filter((s) => s.session_date === "2026-12-02");
  const rows = bookModeByBook(books, inPeriod);
  expect(rows[0].totalMinutes).toBe(60);
  expect(rows[0].buckets.map((b) => b.percent)).toEqual([0, 50, 50]);
  expect(rows[0].sessionCount).toBe(2);
});

test("per-book mode gallery respects book-filtered data supplied by the page", () => {
  const rows = bookModeByBook(books, sessions.filter((s) => s.user_book_id === "b"));
  expect(rows.map((r) => r.book.id)).toEqual(["b"]);
});
