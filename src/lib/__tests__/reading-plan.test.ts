import { describe, expect, test } from "vitest";

import { forecastFinish, type PlanSession } from "@/lib/reading-plan";

const book = {
  status: "reading",
  page_count: 300,
  current_page: 100,
  edition_id: "ed1",
  started_on: "2026-12-01",
};
// 30 pages in 60 minutes on three different days: 30 pages an hour.
const session = (day: string, changes: Partial<PlanSession> = {}): PlanSession => ({
  session_date: day,
  duration_minutes: 60,
  pages_read: 30,
  start_page: 0,
  end_page: 30,
  log_type: "pages",
  activity_mode: "reading",
  read_number: 1,
  edition_id: "ed1",
  ...changes,
});
const three = [session("2026-12-10"), session("2026-12-11"), session("2026-12-12")];
const plan = { minutesPerDay: 60, activityMode: "reading" as const };

describe("forecastFinish", () => {
  test("200 pages left at 30 an hour, an hour a day: 7 days", () => {
    expect(forecastFinish(book, three, plan, "2026-12-18")).toMatchObject({
      earliest: "2026-12-24",
      latest: "2026-12-24",
      pagesPerHour: 30,
      remainingPages: 200,
      perDay: null,
    });
  });

  test("a finish-by date gives the daily minutes and pages needed", () => {
    // 4 days including today: 50 pages a day, 100 minutes at 30 pages an hour.
    expect(
      forecastFinish(book, three, { ...plan, finishBy: "2026-12-21" }, "2026-12-18")?.perDay,
    ).toEqual({ minutes: 100, pages: 50 });
    expect(
      forecastFinish(book, three, { ...plan, finishBy: "2026-12-01" }, "2026-12-18")?.perDay,
    ).toBeNull();
  });

  test("needs three measured sessions on different days", () => {
    expect(forecastFinish(book, three.slice(0, 2), plan, "2026-12-18")).toBeNull();
    const sameDay = [session("2026-12-10"), session("2026-12-10"), session("2026-12-11")];
    expect(forecastFinish(book, sameDay, plan, "2026-12-18")).toBeNull();
  });

  test("ignores estimates, other editions, rereads and other modes", () => {
    const noise = [
      session("2026-12-13", { log_type: "percent", start_page: null, end_page: null }),
      session("2026-12-14", { edition_id: "ed-old", pages_read: 300 }),
      session("2026-12-15", { read_number: 2, pages_read: 300 }),
      session("2026-12-16", { activity_mode: "audiobook", pages_read: 300 }),
    ];
    expect(forecastFinish(book, [...three, ...noise], plan, "2026-12-18")?.pagesPerHour).toBe(30);
  });

  test("nothing to forecast for a finished or unsized book", () => {
    expect(forecastFinish({ ...book, status: "finished" }, three, plan, "2026-12-18")).toBeNull();
    expect(forecastFinish({ ...book, page_count: null }, three, plan, "2026-12-18")).toBeNull();
    expect(forecastFinish({ ...book, current_page: 300 }, three, plan, "2026-12-18")).toBeNull();
  });
});
