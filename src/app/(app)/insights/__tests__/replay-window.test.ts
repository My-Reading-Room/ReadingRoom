// Replay (page, Insights tab and a friend's Replay tab) exists only December 10–31.
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, test, vi } from "vitest";
import assert from "node:assert/strict";

const today = vi.hoisted(() => ({ value: "2026-12-15" }));

vi.mock("@/utils/local-today", () => ({ localToday: async () => today.value }));
vi.mock("@/data/insights", () => ({ getInsightsData: async () => ({}) }));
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
  ReplayView: () => createElement("p", null, "REPLAY VIEW"),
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
const closed = ["2026-12-09", "2027-01-01", "2027-06-15"];
const open = ["2026-12-10", "2026-12-31"];

beforeEach(() => {
  today.value = "2026-12-15";
});

test("/insights/replay opens December 10–31 and sends readers to Insights otherwise", async () => {
  for (const day of open) {
    today.value = day;
    assert.match(renderToStaticMarkup(await ReplayPage()), /REPLAY VIEW/, day);
  }
  for (const day of closed) {
    today.value = day;
    await assert.rejects(ReplayPage(), /REDIRECT \/insights$/, day);
  }
});

test("the Insights tabs show Replay only while it is open", () => {
  const tabs = (replayOpen: boolean) =>
    renderToStaticMarkup(createElement(InsightsNav, { replayOpen }));
  assert.match(tabs(true), /href="\/insights\/replay"/);
  assert.doesNotMatch(tabs(false), /Replay/);
  assert.match(tabs(false), /Overview[\s\S]*Books/);
});

test("a friend's room has a Replay tab only December 10–31", async () => {
  today.value = "2026-12-20";
  let html = await friendRoom("replay");
  assert.match(html, /REPLAY VIEW/);
  assert.match(html, /\?tab=replay/);
  for (const day of closed) {
    today.value = day;
    html = await friendRoom("replay");
    assert.match(html, /INSIGHTS VIEW/, day);
    assert.doesNotMatch(html, /REPLAY VIEW|\?tab=replay/, day);
  }
});
