// The Insights overview carries the weekly and monthly recap, and steps back through time.
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test, vi } from "vitest";
import assert from "node:assert/strict";

const address = vi.hoisted(() => ({ query: "" }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/insights",
  useRouter: () => ({ replace: () => {} }),
  useSearchParams: () => new URLSearchParams(address.query),
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) =>
    createElement("a", { href }, children),
}));
vi.mock("@/app/(app)/insights/actions", () => ({
  saveAnnualGoal: async () => ({}),
  saveDailyGoal: async () => ({}),
}));

const { InsightsView } = await import("@/app/(app)/insights/InsightsView");

const read = (session_date: string, duration_minutes: number) => ({
  id: session_date,
  user_book_id: "circe",
  session_date,
  duration_minutes,
  pages_read: 20,
  activity_mode: "reading",
});
const data = {
  ownerId: "me",
  editable: true,
  books: [
    { id: "circe", title: "Circe", status: "finished", finished_on: "2026-12-26", genres: [] },
    { id: "emma", title: "Emma", status: "finished", finished_on: "2026-12-22", genres: [] },
  ],
  sessions: [read("2026-12-14", 30), read("2026-12-22", 40), read("2026-12-29", 15)],
  goals: [{ year: 2026, books_target: 10, daily_minutes_target: 30 }],
  goalHistory: [{ effective_date: "2026-12-27", target_minutes: 60 }],
  profile: { tracking_start_date: "2026-01-01", tracking_start_goal_minutes: 30 },
};
const show = (query: string, section: "overview" | "friend" = "overview") => {
  address.query = query;
  return renderToStaticMarkup(
    createElement(InsightsView, { data: data as never, today: "2026-12-30", section }),
  );
};

test("a past week shows its recap with the goal it had then", () => {
  const html = show("end=2026-12-26");
  assert.match(html, /You read on one day and finished Emma and Circe\.|finished Circe and Emma\./);
  assert.match(html, /Dec 20, 2026 – Dec 26, 2026/);
  assert.match(html, /Your book of the week[\s\S]*100% of your time, finished/);
  assert.match(html, /Also finished/);
  assert.match(html, /Compared with the week before[\s\S]*10m more/);
  assert.match(html, /met your 30 minute goal/);
  assert.doesNotMatch(html, /today still counts|Read today/);
});

test("the key numbers are all there: days, goal days, time, pages, pace and books", () => {
  const html = show("end=2026-12-26");
  const numbers = html.split('aria-label="Key numbers"')[1].split("</section>")[0];
  const shown = [...numbers.matchAll(/insights-stat">([^<]*)</g)].map((m) => m[1]);
  assert.deepEqual(shown, [
    "1 of 7 days",
    "1 of 7 days",
    "0h 40m",
    "20 pages",
    "30.0 pages an hour",
    "2 of 10 books",
  ]);
  assert.match(numbers, /finished in 2026 so far/);
});

test("the running week has no comparison and nothing later", () => {
  const html = show("");
  assert.match(html, /This week/);
  assert.match(html, /You read on one day\./);
  assert.match(html, /met your 60 minute goal/);
  assert.doesNotMatch(html, /Compared with/);
  assert.match(html, /aria-label="Later week" disabled=""/);
  // Future and nonsense dates mean now.
  for (const end of ["2027-02-01", "2026-13-45", "soon"])
    assert.match(show(`end=${end}`), /This week/, end);
});

test("a goal changed mid-month isn't named as one number", () => {
  assert.match(show("period=month"), /met your daily goal/);
});

test("filters and friends' rooms keep the plain overview", () => {
  for (const html of [
    show("end=2026-12-26&book=circe"),
    show("end=2026-12-26&mode=reading"),
    show("end=2026-12-26", "friend"),
  ])
    assert.doesNotMatch(html, /Your book of the week|Biggest day/);
  assert.doesNotMatch(show("end=2026-12-26", "friend"), /Earlier/);
  assert.doesNotMatch(show("period=year"), /Earlier|Biggest day/);
});
