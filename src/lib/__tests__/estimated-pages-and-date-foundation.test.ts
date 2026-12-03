import { expect, test } from "vitest";

import { planDateEvidence, type DateEvidence } from "@/lib/goodreads-review";
import { combinedPageTotals, sessionPageProgress } from "@/lib/insights-period";
import { readingSpeedStats } from "@/lib/reading-metrics";
import { goalProgress } from "@/lib/reader-tools";
import type { BookInput, SessionInput } from "@/lib/types";

test("estimated pages advance page goals and displayed progress, but never measured speed", () => {
  const sessions = [
    {
      id: "exact",
      session_date: "2026-11-24",
      log_type: "pages",
      activity_mode: "reading",
      pages_read: 40,
      duration_minutes: 30,
    },
    {
      id: "estimate",
      session_date: "2026-11-24",
      log_type: "percent",
      activity_mode: "audiobook",
      pages_read: 30, // A corrupted legacy value must never be double-counted.
      estimated_pages: 120,
      duration_minutes: 60,
    },
    {
      id: "time",
      session_date: "2026-11-24",
      log_type: "time_only",
      activity_mode: "reading",
      pages_read: null,
      duration_minutes: 15,
    },
  ] as SessionInput[];

  expect(sessionPageProgress(sessions[1])).toEqual({ measured: 0, estimated: 120, combined: 120 });
  expect(combinedPageTotals(sessions)).toEqual({ measured: 40, estimated: 120, combined: 160 });
  expect(goalProgress("pages", "2026-11-24", "2026-11-24", [], sessions).progress).toBe(160);
  expect(goalProgress("minutes", "2026-11-24", "2026-11-24", [], sessions).progress).toBe(105);
  expect(readingSpeedStats(sessions)).toMatchObject({
    pages: 40,
    minutes: 30,
    measuredSessions: 1,
    excludedSessions: 2,
    pagesPerHour: 80,
  });
});

test("supplemental Goodreads evidence fills only absent dates and is idempotent", () => {
  const book = {
    id: "book-1", title: "Example", goodreads_book_id: "123", status: "finished",
    started_on: null, finished_on: null, tbr_added_on: null,
    notes: "This is private", rating: 4.75, current_page: 100,
  } as BookInput & { id: string };
  const evidence: DateEvidence[] = [
    { title: "Example", goodreads_book_id: "123", type: "finished", start: "2026-05-03", end: "2026-05-11", date: null, invalid: false },
    { title: "Example", goodreads_book_id: "123", type: "tbr", start: null, end: null, date: "2026-01-02", invalid: false },
  ];
  const initial = planDateEvidence(evidence, [book], "2026-11-24");
  expect(initial.changes).toHaveLength(1);
  expect(initial.changes[0].fields).toEqual({
    started_on: "2026-05-03",
    finished_on: "2026-05-11",
    tbr_added_on: "2026-01-02",
  });
  const updated = { ...book, ...initial.changes[0].fields };
  expect(planDateEvidence(evidence, [updated], "2026-11-24").changes).toEqual([]);
  expect(updated.notes).toBe("This is private");
  expect(updated.rating).toBe(4.75);
});

test("supplemental date recovery refuses ambiguous rereads and post-finish TBR activity", () => {
  const book = {
    id: "book-1", title: "Example", status: "finished",
    started_on: null, finished_on: null, tbr_added_on: null,
  } as BookInput & { id: string };
  const passes: DateEvidence[] = [
    { title: "Example", type: "finished", start: "2026-05-03", end: "2026-05-11", date: null, invalid: false },
    { title: "Example", type: "finished", start: "2026-06-03", end: "2026-06-11", date: null, invalid: false },
  ];
  expect(planDateEvidence(passes, [book], "2026-11-24").changes).toEqual([]);
  const afterFinish: DateEvidence[] = [
    { title: "Example", type: "tbr", start: null, end: null, date: "2026-10-01", invalid: false },
  ];
  expect(planDateEvidence(afterFinish, [{ ...book, started_on: "2026-05-03", finished_on: "2026-05-11" }], "2026-11-24").changes).toEqual([]);
});
