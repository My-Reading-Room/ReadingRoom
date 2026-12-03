import { expect, test } from "vitest";
import { parseGoodreadsActivity, previewGoodreadsReview } from "@/lib/goodreads-activity";
import { parseHistoricalAnnualGoals } from "@/lib/historical-annual-goals";
import { forecastBook, goalProgress, readingHighlights } from "@/lib/reader-tools";
import { queuedForm, queueReadingLog, readQueue } from "@/lib/offline-reading-log";
import type { UserBook } from "@/lib/types";

test("Goodreads activity deduplicates only allowlisted reader actions and leaves unmatched timestamps intact", () => {
  const a = {
    user: "Example Reader",
    created_at: "2025-05-01 01:00:00 UTC",
    activity_type: "BookStatusRead",
    activity: "(not provided)",
  };
  const input = [
    {
      activities: [a],
      feeds: [
        a,
        { ...a, activity_type: "Like" },
        { ...a, user: "Someone Else", created_at: "2025-05-02 10:00:00 UTC" },
      ],
    },
  ];
  expect(parseGoodreadsActivity(input, [])).toMatchObject([
    { time: "2025-05-01T01:00:00.000Z", action: "Marked read", title: null, bookId: null },
  ]);
});

test("Review preview uses only written review fields and rejects ambiguous exports", () => {
  const entry = {
    user: "Example Reader",
    book: "Title",
    review: "Good book",
    notes: "hidden",
    rating: 4.25,
    includes_spoilers: "Yes",
  };
  const book = { id: "book1", title: "Title" } as UserBook;
  expect(previewGoodreadsReview([entry], book)).toEqual({
    body: "Good book",
    rating: 4.25,
    spoiler: true,
  });
  expect(previewGoodreadsReview([entry, { ...entry, user: "Someone Else" }], book)).toBeNull();
});

test("Historical annual goal import accepts only explicit dated goal IDs from finished years", () => {
  expect(
    parseHistoricalAnnualGoals(
      [
        { goal_id: "TITLES_READ_YEAR_2025", goal_value: "24" },
        { goal_id: "TITLES_READ_YEAR_2026", goal_value: "36" },
        { goal_id: "TIME_READ_YEAR_2025", goal_value: "100" },
        { goal_id: "TITLES_READ_YEAR_2024", goal_value: "0" },
      ],
      2026,
    ),
  ).toEqual([{ year: 2025, books: 24 }]);
});

test("Goal progress includes estimated page equivalents, excludes untracked audio and undated completions", () => {
  const books = [
    { id: "exact", status: "finished", finished_on: "2026-11-16" },
    {
      id: "approximate",
      status: "finished",
      read_history: [{ number: 1, status: "finished", finished_year: 2026 }],
    },
  ];
  const rows = [
    { session_date: "2026-11-16", pages_read: 20, duration_minutes: 10 },
    { session_date: "2026-11-17", pages_read: null, estimated_pages: 35, duration_minutes: 15 },
    {
      session_date: "2026-11-17",
      pages_read: 40,
      activity_mode: "audiobook",
      duration_minutes: 40,
    },
  ];
  expect(goalProgress("books", "2026-11-16", "2026-11-17", books, rows).progress).toBe(1);
  expect(goalProgress("pages", "2026-11-16", "2026-11-17", books, [{...rows[0], log_type: "pages"}, {...rows[1], log_type: "percent"}, rows[2]]).progress).toBe(55);
  expect(goalProgress("minutes", "2026-11-16", "2026-11-17", books, rows).progress).toBe(65);
});

test("Forecasts use comparable exact logs across different days in the current reading pass", () => {
  const book = {
    id: "a",
    status: "reading",
    current_page: 100,
    page_count: 300,
    started_on: "2026-11-01",
  };
  const rows = [12, 13, 14].map((day) => ({
    user_book_id: "a",
    session_date: `2026-11-${day}`,
    read_number: 1,
    log_type: "pages",
    pages_read: 20,
    start_page: 10,
    end_page: 30,
    duration_minutes: 30,
  }));
  const today = "2026-11-15";
  expect(forecastBook(book, rows.slice(1), today, 30, "reading")).toBeNull();
  expect(forecastBook(book, rows, today, 30, "audiobook")).toBeNull();
  expect(forecastBook(book, rows, today, 30, "reading", "2026-11-24")).toMatchObject({
    earliest: "2026-11-24",
    latest: "2026-11-24",
    requiredMinutes: 30,
    requiredPages: 20,
  });
});

test("Recap highlights use recorded start dates, resolve ties, and require known clock coverage", () => {
  const rows = [
    {
      id: "b",
      session_date: "2026-11-21",
      duration_minutes: 40,
      start_local_time: "23:50",
      activity_mode: "read_listen",
    },
    { id: "a", session_date: "2026-11-20", duration_minutes: 40, start_local_time: "21:10" },
    { id: "c", session_date: "2026-11-21", duration_minutes: 10, start_local_time: "00:15" },
  ];
  expect(readingHighlights(rows)).toMatchObject({
    longest: { id: "a" },
    day: { date: "2026-11-21", minutes: 50 },
    badge: null,
  });
  const five = Array.from({ length: 5 }, (_, i) => ({
    id: String(i),
    session_date: "2026-11-20",
    duration_minutes: 8,
    start_local_time: "21:15",
  }));
  expect(readingHighlights(five).badge?.name).toBe("Night Owl");
});

test("Offline queue isolates owners, retains operation ID, does not store notes and can submit against a reviewed version", () => {
  const map = new Map<string, string>();
  const storage = {
    get length() {
      return map.size;
    },
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    getItem: (k: string) => map.get(k) ?? null,
    key: (i: number) => [...map.keys()][i] ?? null,
  } as Storage;
  const form = new FormData();
  form.set("bookId", "book");
  form.set("bookVersion", "old");
  form.set("notes", "secret");
  const saved = queueReadingLog("a", form, storage, "id", "2026-11-23T00:15:00Z");
  expect(readQueue("b", storage)).toEqual([]);
  expect(readQueue("a", storage)).toEqual([saved]);
  expect(queuedForm(saved, "reviewed").get("bookVersion")).toBe("reviewed");
  expect(queuedForm(saved).get("operation")).toBe("id");
  expect(queuedForm(saved).has("notes")).toBe(false);
});

