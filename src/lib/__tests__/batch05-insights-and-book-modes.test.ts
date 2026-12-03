import assert from "node:assert/strict";
import { test } from "vitest";

import { bookModeMinutes } from "@/lib/book-mode-minutes";
import { addSelectedGenre, selectedGenres } from "@/lib/book-detail-metadata";
import { normalizeGenres, STANDARD_GENRES } from "@/lib/catalog";
import { periodSpec } from "@/lib/insights-period";
import { periodActivityStreaks, periodGoalStreaks } from "@/lib/insights-window";
import { sessionsInReportingPeriod } from "@/lib/tracking-start";
import type { SessionInput } from "@/lib/types";

const session = (
  session_date: string,
  duration_minutes: number,
  activity_mode: "reading" | "audiobook" | "read_listen" = "reading",
  read_number = 1,
): SessionInput => ({ session_date, duration_minutes, activity_mode, read_number, user_book_id: "test" });

test("Book method percentages count combined sessions once and sum to 100", () => {
  const rows = [
    session("2026-12-01", 60),
    session("2026-12-01", 30, "audiobook"),
    session("2026-12-01", 90, "read_listen"),
    session("2026-12-01", 100, "reading", 2),
    session("2026-12-01", 0),
  ];
  const pass1 = bookModeMinutes(rows, { readNumber: 1 });
  assert.equal(pass1.totalMinutes, 180);
  assert.equal(pass1.timedSessions, 3);
  assert.deepEqual(pass1.buckets.map((b) => b.minutes), [60, 30, 90]);
  assert.deepEqual(pass1.buckets.map((b) => b.percent), [33, 17, 50]);
  assert.equal(bookModeMinutes(rows, { readNumber: 2 }).totalMinutes, 100);
  assert.equal(bookModeMinutes(rows, { readNumber: 3 }).totalMinutes, 0);
  assert.deepEqual(bookModeMinutes(rows, { readNumber: 3 }).buckets.map((b) => b.percent), [0, 0, 0]);
});

test("Book method rounding sums to 100 for three equally sized categories", () => {
  const result = bookModeMinutes([
    session("2026-12-01", 1),
    session("2026-12-01", 1, "audiobook"),
    session("2026-12-01", 1, "read_listen"),
  ]);
  assert.equal(result.buckets.reduce((n, b) => n + b.percent, 0), 100);
});

test("Week and month use actual current-year target even if historical annual picker was changed", () => {
  assert.deepEqual(periodSpec("week", "2026-01-01", 2023), {
    start: "2025-12-28", end: "2026-01-03",
    label: periodSpec("week", "2026-01-01", 2023).label,
    year: 2026,
  });
  const december = periodSpec("month", "2026-12-02", 2022);
  assert.deepEqual([december.start, december.end, december.year], ["2026-12-01", "2026-12-31", 2026]);
});

test("Period stats cannot borrow a streak or activity from the previous week/month", () => {
  const now = "2026-12-02";
  const week = periodSpec("week", now, 2026);
  const month = periodSpec("month", now, 2026);
  const rows = [
    session("2025-12-01", 120),
    session("2026-11-28", 60), // outside selected week
    session("2026-11-29", 60),
    session("2026-11-30", 60),
    session("2026-12-01", 60),
  ];
  const periodRows = sessionsInReportingPeriod(rows, {
    periodStart: month.start, periodEnd: month.end, today: now, trackingStart: "2026-11-15",
  });
  assert.deepEqual(periodRows.map((r) => r.session_date), ["2026-12-01"]);
  assert.deepEqual(periodActivityStreaks(rows, week, now, "2026-11-15"), { current: 3, best: 3 });
  assert.deepEqual(periodActivityStreaks(rows, month, now, "2026-11-15"), { current: 1, best: 1 });
  assert.deepEqual(periodGoalStreaks(rows, {
    spec: week, today: now, trackingStart: "2026-11-15",
    goalHistory: [{ effective_date: "2026-11-15", target_minutes: 60 }],
    targetMinutes: 30,
  }), { current: 3, best: 3 });
  assert.deepEqual(periodGoalStreaks(rows, {
    spec: month, today: now, trackingStart: "2026-11-15",
    goalHistory: [{ effective_date: "2026-11-15", target_minutes: 60 }],
    targetMinutes: 30,
  }), { current: 1, best: 1 });
});

test("Historical annual goal streak ends in the selected year, not current year", () => {
  const year = periodSpec("year", "2026-12-02", 2024);
  const rows = [session("2024-12-30", 60), session("2024-12-31", 60), session("2026-12-01", 90)];
  assert.deepEqual(periodGoalStreaks(rows, {
    spec: year, today: "2026-12-02", trackingStart: null,
    goalHistory: [], targetMinutes: 60,
  }), { current: 2, best: 2 });
});

test("Expanded genre taxonomy preserves old assignments and specific subgenres", () => {
  assert.equal(STANDARD_GENRES.length, 37);
  for (const label of ["Epic Fantasy", "Epics & Sagas", "Literary Fiction", "Manga", "Graphic Novels", "Young Adult"])
    assert.ok(STANDARD_GENRES.includes(label));
  assert.deepEqual(normalizeGenres(["Epic Fantasy"]), ["Epic Fantasy"]);
  assert.deepEqual(normalizeGenres(["Anime & Manga"]), ["Manga"]);
  assert.deepEqual(normalizeGenres(["graphic novel"]), ["Graphic Novels"]);
  assert.deepEqual(selectedGenres(["Graphic Novel", "Graphic Novels", "Old shelf tag"]), ["Graphic Novels", "Old shelf tag"]);
  assert.deepEqual(addSelectedGenre(["Old shelf tag"], "epic fantasy"), ["Old shelf tag", "Epic Fantasy"]);
});
