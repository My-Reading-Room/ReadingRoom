// Replay (page, Insights tab and a friend's Replay tab) starts December 10, 2026 and then stays.
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, test, vi } from "vitest";
import assert from "node:assert/strict";

const today = vi.hoisted(() => ({ value: "2026-12-15" }));

vi.mock("@/utils/local-today", () => ({ localToday: async () => today.value }));
vi.mock("@/data/insights", () => ({
  getInsightsData: async () => ({
    ownerId: "viewer",
    books: [],
    sessions: [],
    goals: [],
    goalHistory: [],
    profile: null,
  }),
}));
vi.mock("@/data/friends", () => ({ getReplayCircle: async () => null }));
vi.mock("@/data/shelf", () => ({ getShelfData: async () => ({ books: [] }) }));
vi.mock("@/utils/supabase/server", () => ({
  requireUser: async () => ({
    claims: { sub: "viewer" },
    supabase: {
      rpc: async () => ({ data: true }),
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: { display_name: "Sam", avatar: null } }),
          }),
        }),
      }),
    },
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
  notFound: () => {
    throw new Error("NOT FOUND");
  },
  usePathname: () => "/insights",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) =>
    createElement("a", { href }, children),
}));
// The views themselves are tested elsewhere; here they only mark which one rendered.
vi.mock("@/app/(app)/insights/replay/ReplayView", () => ({
  ReplayView: ({ year }: { year: number }) => createElement("p", null, `REPLAY VIEW ${year}`),
}));
vi.mock("@/app/(app)/insights/InsightsView", () => ({
  InsightsView: () => createElement("p", null, "INSIGHTS VIEW"),
}));
vi.mock("@/app/(app)/library/LibraryView", () => ({
  LibraryView: () => createElement("p", null, "BOOKS VIEW"),
}));

const { default: ReplayPage } = await import("@/app/(app)/insights/replay/page");
const { InsightsNav } = await import("@/app/(app)/insights/InsightsNav");
const { default: FriendPage } = await import("@/app/(app)/friends/[id]/page");

const FRIEND = "3f0f7b52-5a3a-4d0e-9c1b-2a7f3e9d1c11";
const friendRoom = async (tab: string) =>
  renderToStaticMarkup(
    await FriendPage({
      params: Promise.resolve({ id: FRIEND }),
      searchParams: Promise.resolve({ tab }),
    } as never),
  );
const closed = ["2026-06-15", "2026-12-09"];
const replayPage = async (year?: string, more: Record<string, string> = {}) =>
  renderToStaticMarkup(
    await ReplayPage({
      searchParams: Promise.resolve({ year, ...more }),
      params: Promise.resolve({}),
    } as never),
  );

beforeEach(() => {
  today.value = "2026-12-15";
});

test("/insights/replay opens December 10, 2026 and keeps finished years for good", async () => {
  for (const [day, asked, shown] of [
    ["2026-12-10", undefined, "2026"],
    ["2026-12-31", undefined, "2026"],
    ["2027-01-01", undefined, "2026"],
    ["2027-06-15", "2026", "2026"],
    ["2027-12-10", undefined, "2027"],
    ["2027-12-10", "2026", "2026"],
    // Years without a Replay fall back to the newest one.
    ["2027-06-15", "2027", "2026"],
    ["2027-06-15", "nonsense", "2026"],
    ["2027-01-31", undefined, "2026"],
  ] as const) {
    today.value = day;
    assert.match(await replayPage(asked), new RegExp(`REPLAY VIEW ${shown}`), day);
  }
  for (const day of closed) {
    today.value = day;
    await assert.rejects(replayPage("2026"), /REDIRECT \/insights$/, day);
  }
});

test("Replay is annual only: old week and month links open the overview", async () => {
  today.value = "2026-12-30";
  await assert.rejects(
    replayPage(undefined, { kind: "month", end: "2026-11-30" }),
    /REDIRECT \/insights\?period=month&end=2026-11-30$/,
  );
  await assert.rejects(replayPage(undefined, { kind: "week" }), /REDIRECT \/insights$/);
});

test("the Insights tabs always include Replay", () => {
  assert.match(
    renderToStaticMarkup(createElement(InsightsNav)),
    /Overview[\s\S]*href="\/insights\/replay"/,
  );
});

test("a friend's room keeps its Replay tab once Replay has opened", async () => {
  let html = "";
  for (const day of ["2026-12-20", "2027-03-01"]) {
    today.value = day;
    html = await friendRoom("replay");
    assert.match(html, /REPLAY VIEW 2026/);
    assert.match(html, /\?tab=replay/);
  }
  for (const day of closed) {
    today.value = day;
    html = await friendRoom("replay");
    assert.match(html, /INSIGHTS VIEW/, day);
    assert.doesNotMatch(html, /REPLAY VIEW|\?tab=replay/, day);
  }
});
