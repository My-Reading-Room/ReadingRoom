import { test } from "vitest";
import assert from "node:assert/strict";

import { journalDay, recentJournal } from "@/lib/book-journal";

test("journal days read naturally", () => {
  assert.equal(journalDay("2026-12-28", "2026-12-28"), "Today");
  assert.equal(journalDay("2026-12-27", "2026-12-28"), "Yesterday");
  assert.equal(journalDay("2026-12-23", "2026-12-28"), "Wednesday");
  assert.equal(journalDay("2026-12-01", "2026-12-28"), "Dec 1");
  assert.equal(journalDay("2025-12-01", "2026-12-28"), "Dec 1, 2025");
});

test("recent journal: newest first, pages, estimates and listening", () => {
  const rows = recentJournal(
    [
      {
        id: "a",
        session_date: "2026-12-26",
        duration_minutes: 30,
        pages_read: 19,
        log_type: "pages",
      },
      {
        id: "b",
        session_date: "2026-12-28",
        duration_minutes: 18,
        pages_read: 12,
        log_type: "pages",
        activity_mode: "audiobook",
      },
      { id: "c", session_date: "2026-12-27", duration_minutes: 1, log_type: "time_only" },
      {
        id: "d",
        session_date: "2026-12-20",
        duration_minutes: 40,
        log_type: "percent",
        estimated_pages: 25,
      },
      { id: "future", session_date: "2026-12-30", duration_minutes: 5 },
    ],
    "2026-12-28",
  );
  assert.deepEqual(
    rows.map((r) => [r.day, r.amount, r.time]),
    [
      ["Today", "12 pages", "18 minutes listening"],
      ["Yesterday", "time only", "1 minute"],
      ["Saturday", "19 pages", "30 minutes"],
      ["Dec 20", "about 25 pages", "40 minutes"],
    ],
  );
});
