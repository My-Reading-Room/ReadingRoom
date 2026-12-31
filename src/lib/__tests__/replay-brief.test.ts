// The short weekly and monthly recaps: their sentence, comparison and yearly goal line.
import { test } from "vitest";
import assert from "node:assert/strict";

import { buildReadingReplay, overviewPeriod, replayPeriod } from "@/lib/reading-replay";
import {
  briefComparison,
  briefHeadline,
  firstReadingDay,
  noteIsFresh,
  recapHref,
  recapTomorrow,
  replayBrief,
  type BriefKind,
} from "@/lib/replay-brief";
import type { BookInput, SessionInput } from "@/lib/types";

const TODAY = "2026-12-30"; // a Wednesday: last week is Dec 20–26, last month November
const read = (session_date: string, duration_minutes: number, user_book_id = "circe") => ({
  user_book_id,
  session_date,
  duration_minutes,
  pages_read: 10,
});
const book = (id: string, title: string, finished_on?: string): BookInput => ({
  id,
  title,
  genres: ["Fantasy"],
  status: finished_on ? "finished" : "reading",
  finished_on: finished_on ?? null,
});
const recap = (
  kind: BriefKind,
  sessions: SessionInput[],
  books: BookInput[] = [book("circe", "Circe")],
  trackingStart = "2026-01-01",
) =>
  buildReadingReplay({
    books,
    sessions,
    trackingStart,
    period: replayPeriod(kind, TODAY),
    today: TODAY,
  });

test("the headline names the days and the books, and stays quiet when nothing happened", () => {
  const week = [read("2026-12-20", 40), read("2026-12-22", 25)];
  assert.equal(briefHeadline(recap("week", week)), "You read on two days.");
  assert.equal(
    briefHeadline(recap("week", week, [book("circe", "Circe", "2026-12-26")])),
    "You read on two days and finished Circe.",
  );
  const three = ["a", "b", "c"].map((id) => book(id, id, "2026-12-21"));
  assert.equal(briefHeadline(recap("week", [], three)), "You finished three books.");
  const daily = Array.from({ length: 7 }, (_, i) => read(`2026-12-${20 + i}`, 10));
  assert.equal(briefHeadline(recap("week", daily)), "You read every single day.");
  assert.equal(briefHeadline(recap("week", [])), null);
  // Reading outside the finished week doesn't count.
  assert.equal(briefHeadline(recap("week", [read("2026-12-27", 60)])), null);
});

test("the running week counts to today and is never compared; a finished one is sealed", () => {
  const running = overviewPeriod("week", "2027-01-02", TODAY);
  assert.deepEqual(
    [running.start, running.end, running.visibleEnd, running.elapsed, running.full],
    ["2026-12-27", "2027-01-02", TODAY, 4, false],
  );
  const now = buildReadingReplay({
    books: [book("circe", "Circe")],
    sessions: [read("2026-12-28", 20), read("2026-12-21", 90)],
    trackingStart: "2026-01-01",
    period: running,
    today: TODAY,
  });
  assert.equal(briefHeadline(now), "You read on one day.");
  assert.equal(briefComparison(now), null);
  assert.deepEqual(overviewPeriod("month", "2026-11-30", TODAY), replayPeriod("month", TODAY));
  // A Saturday is still running until it is over.
  assert.equal(overviewPeriod("week", "2026-12-26", "2026-12-26").full, false);
  assert.equal(recapHref("week", "2026-12-26"), "/insights?end=2026-12-26");
  assert.equal(recapHref("month", "2026-11-30"), "/insights?period=month&end=2026-11-30");
});

test("the comparison is plain, and only made with a whole tracked period", () => {
  const compare = (now: number, before: number, trackingStart?: string) =>
    briefComparison(
      recap(
        "week",
        [read("2026-12-22", now), read("2026-12-18", before)],
        undefined,
        trackingStart,
      ),
    );
  assert.deepEqual(compare(100, 60), { label: "Compared with the week before", value: "40m more" });
  assert.equal(compare(70, 110)!.value, "1h 10m, then 1h 50m");
  assert.equal(compare(60, 60)!.value, "The same time");
  assert.equal(compare(60, 0), null);
  assert.equal(compare(100, 60, "2026-12-15"), null);
  const month = recap("month", [read("2026-11-05", 90), read("2026-10-05", 30)]);
  assert.equal(briefComparison(month)!.label, "Compared with October");
});

test("a month shows that year's goal as it stood on its last day", () => {
  const books = [
    book("a", "A", "2026-03-01"),
    book("b", "B", "2026-11-30"),
    book("c", "C", "2026-12-02"),
    book("d", "D", "2025-05-05"),
  ];
  const november = recap("month", [], books);
  assert.deepEqual(replayBrief(november, books, 24).yearGoal, { done: 2, target: 24 });
  assert.equal(replayBrief(november, books, null).yearGoal, null);
  assert.equal(replayBrief(recap("week", [], books), books, 24).yearGoal, null);
});

test("notes on Today last until the next week, or two weeks for a month", () => {
  assert.equal(noteIsFresh("week", "2026-12-26", "2026-12-27"), true);
  assert.equal(noteIsFresh("week", "2026-12-26", "2027-01-02"), true);
  assert.equal(noteIsFresh("week", "2026-12-26", "2027-01-03"), false);
  assert.equal(noteIsFresh("month", "2026-11-30", "2026-12-14"), true);
  assert.equal(noteIsFresh("month", "2026-11-30", "2026-12-15"), false);
  assert.equal(recapTomorrow("2026-12-26", 30), true);
  assert.equal(recapTomorrow("2026-12-26", 0), false);
  assert.equal(recapTomorrow("2026-12-25", 30), false);
});

test("stepping back stops at the first tracked day with reading", () => {
  const sessions = [read("2026-05-01", 10), read("2025-12-01", 10), read("2026-03-01", 10)];
  assert.equal(firstReadingDay(sessions, "2026-01-01"), "2026-03-01");
  assert.equal(firstReadingDay([], "2026-01-01"), null);
});
