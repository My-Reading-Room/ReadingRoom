// Replay is year-only and opens from December 10 to December 31.
import { test } from "vitest";
import assert from "node:assert/strict";

import { buildReadingReplay, replayWindowOpen, yearSoFarPeriod } from "@/lib/reading-replay";

test("the Replay window is December 10 through 31", () => {
  assert.equal(replayWindowOpen("2026-12-09"), false);
  assert.equal(replayWindowOpen("2026-12-10"), true);
  assert.equal(replayWindowOpen("2026-12-31"), true);
  assert.equal(replayWindowOpen("2027-01-01"), false);
  assert.equal(replayWindowOpen("2026-11-15"), false);
});

test("year so far runs from January 1 to today and compares with the same days last year", () => {
  const p = yearSoFarPeriod("2026-12-14");
  assert.equal(p.kind, "year");
  assert.equal(p.start, "2026-01-01");
  assert.equal(p.visibleEnd, "2026-12-14");
  assert.equal(p.full, false);
  assert.equal(p.label, "2026");
  assert.equal(p.previousVisibleEnd, "2025-12-14");
  assert.equal(yearSoFarPeriod("2028-02-29").previousVisibleEnd, "2027-02-28");
});

test("a year-so-far Replay counts this year's sessions up to today only", () => {
  const books = [{ id: "b", title: "Dune", status: "reading" }];
  const sessions = [
    { user_book_id: "b", session_date: "2026-03-01", duration_minutes: 30, pages_read: 20 },
    { user_book_id: "b", session_date: "2026-12-12", duration_minutes: 15, pages_read: 10 },
    { user_book_id: "b", session_date: "2025-06-01", duration_minutes: 99, pages_read: 99 },
  ];
  const recap = buildReadingReplay({
    books,
    sessions,
    today: "2026-12-14",
    period: yearSoFarPeriod("2026-12-14"),
  });
  assert.equal(recap.minutes, 45);
  assert.equal(recap.period.label, "2026");
});
