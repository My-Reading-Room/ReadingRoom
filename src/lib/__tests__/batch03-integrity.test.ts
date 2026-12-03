import { describe, expect, test } from "vitest";

import { applyBookEdits, type BookEditForm } from "@/lib/book-edits";
import { friendActivityFeed } from "@/lib/friend-feed";
import { editReadingHistory, readingPasses } from "@/lib/reading-history";
import { sessionPageStart } from "@/lib/session-page-progress";
import type { BookInput } from "@/lib/types";

const baseBook = {
  id: "book", user_id: "me", title: "The Book", status: "reading",
  started_on: "2026-11-01", finished_on: null, current_page: 120, page_count: 500,
};
const form: BookEditForm = {
  status: "finished", rating: "", started_on: "2026-11-01", finished_on: "2026-11-19",
  finished_local_time: "19:30", finished_time_zone: "America/Los_Angeles", page_count: "500", current_page: "120", isbn: "", asin: "",
  cover_url: "", publisher: "", binding: "", edition_year: "", original_published_year: "",
  height_mm: "", thickness_mm: "", genres: "", tbr_added_on: "", series_name: "",
  series_number: "", series_total: "", notes: "",
};
function saved(changes: Partial<BookEditForm> = {}, book: BookInput = baseBook) {
  const result = applyBookEdits(book, { ...form, ...changes }, { today: "2026-11-19", hasChapters: false });
  if ("error" in result) throw new Error(result.error);
  return result.book;
}

describe("known completion times never become invented midnight times", () => {
  test("first finish creates explicit pass with actual local time, no schema change", () => {
    const book = saved();
    expect(readingPasses(book)[0].finished_local_time).toBe("19:30");
    expect(readingPasses(book)[0].finished_time_zone).toBe("America/Los_Angeles");
    expect(readingPasses(book)[0].finished_time_source).toBe("entered");
    const feed = friendActivityFeed({
      viewerId: "me", books: [book], today: "2026-11-20",
    }).events;
    expect(feed.find((e) => e.kind === "finished")?.localTime).toBe("19:30");
  });
  test("historical completed books remain date-only and do not appear at midnight", () => {
    const book = { ...baseBook, status: "finished", finished_on: "2020-09-01" };
    const feed = friendActivityFeed({ viewerId: "me", books: [book], today: "2026-11-20" }).events;
    expect(feed.find((e) => e.kind === "finished")?.localTime).toBeUndefined();
  });
  test("same-day ordering uses real completion time, not finish-before-session", () => {
    const book = saved();
    const feed = friendActivityFeed({ viewerId: "me", books: [book], today: "2026-11-20",
      sessions: [{ id: "session", user_id: "me", user_book_id: "book",
        session_date: "2026-11-19", duration_minutes: 20, start_local_time: "18:15" }],
    }).events;
    expect(feed.slice(0, 2).map((e) => [e.kind, e.localTime])).toEqual([
      ["finished", "19:30"], ["session", "18:15"],
    ]);
  });
  test("changing finish day clears old time; reread pass preserves independent finish times", () => {
    const original = saved();
    const second = editReadingHistory(original, [
      { status: "finished", started_on: "2026-11-01", finished_on: "2026-11-19", finished_local_time: "19:30" },
      { status: "finished", started_on: "2026-11-21", finished_on: "2026-12-01", finished_local_time: "08:15" },
    ]);
    expect(readingPasses(second).map((p) => p.finished_local_time)).toEqual(["19:30", "08:15"]);
    const changed = saved({ finished_on: "2026-11-20", finished_local_time: "" }, original);
    expect(readingPasses(changed)[0].finished_local_time).toBeNull();
    expect(() => editReadingHistory(original, [
      { status: "finished", finished_on: "2026-11-19", finished_local_time: "26:10" },
    ])).toThrow(/time/);
  });
});

describe("session checkpoints and editing are pass-scoped and chronological", () => {
  const one = { id: "one", user_book_id: "book", session_date: "2026-11-10", created_at: "2026-11-10T20:00:00Z", read_number: 1,
    log_type: "pages", start_page: 90, end_page: 120 };
  const two = { id: "two", user_book_id: "book", session_date: "2026-11-11", created_at: "2026-11-11T20:00:00Z", read_number: 1,
    log_type: "pages", start_page: 120, end_page: 145 };
  const three = { id: "three", user_book_id: "book", session_date: "2026-11-12", created_at: "2026-11-12T20:00:00Z", read_number: 1,
    log_type: "pages", start_page: 145, end_page: 160 };
  test("after deleting latest checkpoint, next session starts from restored current page", () => {
    expect(sessionPageStart({ ...baseBook, current_page: 145 }, [one, two],
      { date: "2026-11-13", readNumber: 1, currentPass: 1 }).startPage).toBe(145);
    expect(sessionPageStart({ ...baseBook, current_page: 120 }, [one],
      { date: "2026-11-13", readNumber: 1, currentPass: 1 }).startPage).toBe(120);
  });
  test("removing a middle session does not roll back the latest known page", () => {
    const ctx = sessionPageStart({ ...baseBook, current_page: 160 }, [one, three],
      { date: "2026-11-13", readNumber: 1, currentPass: 1 });
    expect(ctx.startPage).toBe(160);
  });
  test("same-date sessions resolve by creation + id; edited log remains distinct", () => {
    const earlier = { ...one, session_date: "2026-11-11", created_at: "2026-11-11T20:00:00Z", id: "a" };
    const edited = { ...two, created_at: earlier.created_at, id: "b" };
    const later = { ...three, session_date: "2026-11-11", created_at: earlier.created_at, id: "c" };
    // The real API may include the row being edited; never treat it as its own predecessor.
    const ctx = sessionPageStart(baseBook, [earlier, edited, later],
      { date: "2026-11-11", readNumber: 1, currentPass: 1, editing: edited });
    expect(ctx.startPage).toBe(120);
    expect(ctx.nextStartPage).toBe(145);
  });
  test("reread page history is never taken from the original pass", () => {
    const previousPass = sessionPageStart(baseBook, [one, two, { ...three, read_number: 2, end_page: 15 }],
      { date: "2026-11-13", readNumber: 2, currentPass: 3 });
    expect(previousPass.startPage).toBe(15);
    expect(previousPass.source).toBe("previous-session");
  });
});
