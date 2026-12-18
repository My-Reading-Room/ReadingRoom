import { describe, expect, test } from "vitest";

import { planFinishBook } from "@/lib/finish-book";
import { editReadingHistory, readingPasses, updateLatestPass } from "@/lib/reading-history";
import { finishFromLoggedSession, suggestedCompletedStart } from "@/lib/session-completion-time";
import { planSessionLog, type SessionLogInput } from "@/lib/session-log";

// Completion-time cases from Cy's PR #51 (Batch 09).
describe("finish time from the logged session", () => {
  test("is the recorded start plus minutes", () => {
    expect(
      finishFromLoggedSession({
        date: "2026-12-02",
        startTime: "18:10",
        minutes: 80,
        timeZone: "America/Los_Angeles",
      }),
    ).toEqual({ date: "2026-12-02", time: "19:30" });
  });
  test("rolls across midnight", () => {
    expect(
      finishFromLoggedSession({
        date: "2026-12-01",
        startTime: "23:20",
        minutes: 70,
        timeZone: "America/Los_Angeles",
      }),
    ).toEqual({ date: "2026-12-02", time: "00:30" });
  });
  test("is never invented without a recorded start", () => {
    expect(
      finishFromLoggedSession({ date: "2026-11-01", startTime: null, minutes: 45 }),
    ).toBeNull();
    expect(suggestedCompletedStart({ date: "2026-11-01", today: "2026-12-02", minutes: 45 })).toBe(
      "",
    );
  });
  test("is withheld on a daylight-saving change day", () => {
    expect(
      finishFromLoggedSession({
        date: "2026-11-01",
        startTime: "01:30",
        minutes: 90,
        timeZone: "America/Los_Angeles",
      }),
    ).toBeNull();
  });
});

const book = {
  id: "dune",
  title: "Dune",
  status: "reading",
  page_count: 604,
  current_page: 580,
  started_on: "2026-11-01",
};
const input = (changes: Partial<SessionLogInput> = {}): SessionLogInput => ({
  date: "2026-12-01",
  minutes: "40",
  mode: "reading",
  method: "pages",
  pass: "auto",
  startTime: "21:00",
  endingPage: "604",
  startingPage: "",
  audioStart: "",
  audioEnd: "",
  ...changes,
});
const planned = (changes: Partial<SessionLogInput> = {}) => {
  const plan = planSessionLog(book, [], input(changes), { today: "2026-12-02" });
  if ("error" in plan) throw new Error(plan.error);
  return plan;
};
const fields = { finishedZone: "America/Los_Angeles", rating: "4.5" };

describe("finishing a book with its last session", () => {
  test("finishes on the session's day with its calculated time and the rating", () => {
    expect(planFinishBook(book, [], planned(), fields, "2026-12-02")).toEqual({
      ok: true,
      date: "2026-12-01",
      time: "21:40",
      zone: "America/Los_Angeles",
      rating: 4.5,
    });
  });
  test("stays date-only without a time zone or a start time", () => {
    expect(
      planFinishBook(book, [], planned(), { ...fields, finishedZone: "" }, "2026-12-02"),
    ).toMatchObject({
      ok: true,
      time: null,
      zone: null,
    });
    expect(
      planFinishBook(book, [], planned({ startTime: "" }), fields, "2026-12-02"),
    ).toMatchObject({
      ok: true,
      date: "2026-12-01",
      time: null,
    });
  });
  test("a blank rating keeps the current one", () => {
    expect(
      planFinishBook(book, [], planned(), { ...fields, rating: "" }, "2026-12-02"),
    ).toMatchObject({
      rating: null,
    });
  });
  test("is refused when it can't be right", () => {
    const fail = (r: ReturnType<typeof planFinishBook>) => r.ok === false;
    expect(
      fail(planFinishBook({ ...book, status: "finished" }, [], planned(), fields, "2026-12-02")),
    ).toBe(true);
    expect(
      fail(
        planFinishBook(
          book,
          [{ read_number: 1, session_date: "2026-12-02" }],
          planned(),
          fields,
          "2026-12-02",
        ),
      ),
    ).toBe(true);
    expect(
      fail(planFinishBook(book, [], planned({ startTime: "23:50" }), fields, "2026-12-01")),
    ).toBe(true);
    expect(
      fail(planFinishBook(book, [], planned(), { ...fields, rating: "4.1" }, "2026-12-02")),
    ).toBe(true);
  });
});

describe("finish times on read-throughs", () => {
  const finished = {
    status: "finished",
    finished_on: "2026-12-01",
    read_history: [
      {
        number: 1,
        status: "finished",
        started_on: "2026-11-01",
        finished_on: "2026-12-01",
        finished_local_time: "21:40",
        finished_time_zone: "America/Los_Angeles",
        finished_time_source: "calculated",
      },
    ],
  };
  test("are read from the saved history", () => {
    expect(readingPasses(finished)[0]).toMatchObject({
      finished_local_time: "21:40",
      finished_time_source: "calculated",
    });
  });
  test("survive editing read history while the finish date stands", () => {
    const edited = editReadingHistory(finished, [
      { status: "finished", started_on: "2026-10-30", finished_on: "2026-12-01" },
    ]);
    expect(edited.read_history[0].finished_local_time).toBe("21:40");
  });
  test("go when the finish date changes", () => {
    const edited = editReadingHistory(finished, [
      { status: "finished", started_on: "2026-11-01", finished_on: "2026-12-02" },
    ]);
    expect(edited.read_history[0].finished_local_time).toBeUndefined();
    const updated = updateLatestPass(finished, { ...finished, finished_on: "2026-12-02" });
    expect(
      (updated.read_history as { finished_local_time?: string }[])[0].finished_local_time,
    ).toBeUndefined();
  });
  test("are dropped when invalid", () => {
    const bad = {
      ...finished,
      read_history: [{ ...finished.read_history[0], finished_local_time: "25:00" }],
    };
    expect(readingPasses(bad)[0].finished_local_time).toBeUndefined();
  });
});
