import { test } from "vitest";
import assert from "node:assert/strict";

import { addDays } from "@/lib/insights-period";
import {
  scorePlayer,
  seasonLastDay,
  seasonMonths,
  seasonName,
  seasonPhase,
  seasonStandings,
  type SeasonEntry,
} from "@/lib/season";

const jan = { start_month: "2027-01-01", months: 1, ended_on: null };
const entry = (over: Partial<SeasonEntry>): SeasonEntry => ({
  user_id: "a",
  kind: "session",
  on_date: "2027-01-05",
  title: "Dune",
  minutes: 30,
  pages: null,
  activity_mode: "reading",
  is_pick: false,
  ...over,
});
const points = (entries: SeasonEntry[], season = jan, today = "2027-02-20") =>
  Object.fromEntries(
    scorePlayer("a", entries, season, today).byReason.map((r) => [r.reason, r.points]),
  );

test("sessions score by pages or minutes, by how they were read", () => {
  assert.deepEqual(points([entry({ pages: 25 })]), { reading: 2.5, streak: 0.5 });
  assert.deepEqual(points([entry({ activity_mode: "audiobook", minutes: 40, pages: 30 })]), {
    audiobook: 2,
    streak: 0.5,
  });
  assert.deepEqual(points([entry({ activity_mode: "read_listen", minutes: 90, pages: 40 })]), {
    read_listen: 2,
    streak: 0.5,
  });
});

test("one session of an hour or more earns the power bonus; two short ones don't", () => {
  assert.equal(points([entry({ minutes: 60 })]).power, 1);
  assert.equal(points([entry({ minutes: 59 }), entry({ minutes: 59 })]).power, undefined);
});

test("a finish is worth 3 plus 1.5 per 100 pages, with no cap", () => {
  const finish = (pages: number | null) =>
    points([entry({ kind: "finish", minutes: null, pages })]);
  assert.deepEqual(finish(300), { finish: 7.5 });
  assert.deepEqual(finish(1200), { finish: 21 });
  assert.deepEqual(finish(null), { finish: 3 });
});

test("the group pick adds 5 once a month, on top of the finish", () => {
  const pick = entry({ kind: "finish", pages: 200, is_pick: true });
  assert.deepEqual(points([pick]), { finish: 6, pick: 5 });
  assert.equal(points([pick, { ...pick, on_date: "2027-01-20" }]).pick, 5);
});

test("streaks give 0.5, then 1 a day, and start over after a gap", () => {
  const on = (...days: string[]) => days.map((d) => entry({ on_date: `2027-01-${d}` }));
  assert.equal(points(on("01")).streak, 0.5);
  assert.equal(points(on("01", "02", "03")).streak, 2.5);
  assert.equal(points(on("01", "02", "04")).streak, 2);
  assert.equal(points([...on("01"), ...on("01")]).streak, 0.5, "a day counts once");
});

test("a perfect month is every day of it", () => {
  const days = Array.from({ length: 31 }, (_, i) => entry({ on_date: addDays("2027-01-01", i) }));
  assert.deepEqual(points(days), { streak: 30.5, perfect: 10 });
  assert.equal(points(days.slice(1)).perfect, undefined);
});

test("only days inside the season count, up to today or the day it was ended", () => {
  const rows = ["2026-12-31", "2027-01-10", "2027-01-20", "2027-02-01"].map((on_date) =>
    entry({ on_date, pages: 10 }),
  );
  assert.equal(points(rows).reading, 2);
  assert.equal(points(rows, jan, "2027-01-15").reading, 1);
  assert.equal(points(rows, { ...jan, ended_on: "2027-01-12" } as never).reading, 1);
});

test("the total is exactly the sum of the lines", () => {
  const rows = Array.from({ length: 20 }, (_, i) =>
    entry({ on_date: addDays("2027-01-01", i), pages: 7 + i, minutes: 61 }),
  );
  const s = scorePlayer("a", rows, jan, "2027-02-20");
  const cents = s.lines.reduce((n, l) => n + Math.round(l.points * 100), 0);
  assert.equal(Math.round(s.points * 100), cents);
  assert.ok(s.lines[0].date >= s.lines.at(-1)!.date, "newest first");
});

test("standings rank by points, and ties share a place", () => {
  const players = ["a", "b", "c", "d"].map((id) => ({ id, name: id, avatar: null }));
  const rows = [
    entry({ user_id: "a", pages: 10 }),
    entry({ user_id: "b", pages: 50 }),
    entry({ user_id: "c", pages: 10 }),
  ];
  assert.deepEqual(
    seasonStandings(players, rows, jan, "2027-01-31").map((s) => [s.name, s.rank]),
    [
      ["b", 1],
      ["a", 2],
      ["c", 2],
      ["d", 4],
    ],
  );
});

test("months, names and phases", () => {
  const long = { start_month: "2026-12-01", months: 3, ended_on: null };
  assert.deepEqual(seasonMonths(long), ["2026-12-01", "2027-01-01", "2027-02-01"]);
  assert.equal(seasonLastDay(long), "2027-02-28");
  assert.equal(seasonName(long), "December 2026 to February 2027");
  assert.equal(seasonName(jan), "January 2027");
  const at = (d: string) => seasonPhase(jan, d);
  assert.deepEqual(
    ["2026-12-31", "2027-01-01", "2027-01-31", "2027-02-01", "2027-02-03", "2027-02-04"].map(at),
    ["upcoming", "running", "running", "settling", "settling", "final"],
  );
});
