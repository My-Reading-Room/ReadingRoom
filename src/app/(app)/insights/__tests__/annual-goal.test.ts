// Each year keeps its own books goal: only the current year's can change.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, test, vi } from "vitest";
import assert from "node:assert/strict";

const saved = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[] }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/utils/supabase/server", () => ({
  requireUser: async () => ({
    claims: { sub: "me" },
    supabase: {
      from: () => ({
        select: () => ({
          eq: async () => ({ data: [{ year: 2025, daily_minutes_target: 45 }] }),
        }),
        upsert: async (row: Record<string, unknown>) => {
          saved.rows.push(row);
          return { error: null };
        },
      }),
    },
  }),
}));

const { saveAnnualGoal } = await import("@/app/(app)/insights/actions");
const { AnnualGoal } = await import("@/app/(app)/insights/GoalForms");

const save = (year: number, books: number, today: string) => {
  vi.setSystemTime(new Date(`${today}T12:00:00Z`));
  const form = new FormData();
  form.set("year", String(year));
  form.set("books_target", String(books));
  form.set("today", today);
  return saveAnnualGoal({}, form);
};
beforeEach(() => {
  saved.rows = [];
});

test("changing 50 to 75 writes only this year's row", async () => {
  const result = await save(2026, 75, "2026-12-30");
  assert.match(result.message!, /2026 goal is saved/);
  assert.deepEqual(saved.rows, [
    { user_id: "me", year: 2026, books_target: 75, daily_minutes_target: 45 },
  ]);
});

test("a finished or future year can't be changed", async () => {
  assert.match((await save(2025, 75, "2026-12-30")).error!, /Only this year/);
  assert.match((await save(2027, 75, "2026-12-30")).error!, /Only this year/);
  // A page left open past New Year's Eve still names the old year.
  assert.match((await save(2026, 75, "2027-01-01")).error!, /Only this year/);
  assert.deepEqual(saved.rows, []);
});

test("on January 1 the new year takes its own goal, keeping the daily minutes", async () => {
  assert.match((await save(2027, 60, "2027-01-01")).message!, /2027 goal is saved/);
  assert.deepEqual(saved.rows, [
    { user_id: "me", year: 2027, books_target: 60, daily_minutes_target: 45 },
  ]);
});

test("this year has a form; earlier years only state their goal", () => {
  const show = (year: number, target: number | null) =>
    renderToStaticMarkup(createElement(AnnualGoal, { year, thisYear: 2026, target }));
  assert.match(show(2026, 50), /Books in 2026[\s\S]*Save 2026 goal/);
  assert.match(show(2026, null), /Set 2026 goal/);
  assert.match(show(2025, 24), /Your 2025 goal was 24 books/);
  assert.match(show(2024, null), /No goal was set for 2024/);
  assert.doesNotMatch(show(2025, 24), /<form/);
});
