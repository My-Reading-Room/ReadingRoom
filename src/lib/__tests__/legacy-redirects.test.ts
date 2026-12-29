// Old addresses still open the right page. Applies Next's documented redirect
// rules (exact path, `has` query match, query passed through) to the list in
// next.config.ts; the real server was also checked with curl in the browser pass.
import { test } from "vitest";
import assert from "node:assert/strict";

import { LEGACY_REDIRECTS } from "@/lib/legacy-redirects";

function follow(url: string): string {
  const [path, query = ""] = url.split("?");
  const params = new URLSearchParams(query);
  for (const r of LEGACY_REDIRECTS) {
    if (r.source !== path) continue;
    const named: Record<string, string> = {};
    const matched = (r.has ?? []).every((h) => {
      if (h.type !== "query") return false;
      const value = params.get(h.key);
      const m = value != null && h.value ? new RegExp(`^${h.value}$`).exec(value) : null;
      Object.assign(named, m?.groups ?? {});
      return Boolean(m);
    });
    if (!matched) continue;
    const [destPath, destQuery = ""] = r.destination.split("?");
    const out = new URLSearchParams(destQuery);
    params.forEach((v, k) => out.set(k, v));
    const resolved = destPath.replace(/:(\w+)/g, (_, name: string) => named[name] ?? "");
    return out.size ? `${resolved}?${out}` : resolved;
  }
  return url;
}

test("old library and shelf addresses open Every book and Add a book", () => {
  assert.equal(follow("/library"), "/books");
  assert.equal(follow("/library?list=abc"), "/books?list=abc");
  assert.equal(follow("/library/add?from=log"), "/books/add?from=log");
  assert.equal(follow("/library/import"), "/books/add?section=import");
  assert.equal(follow("/library/shelves"), "/books/add?section=shelves");
  assert.equal(follow("/shelf"), "/books?view=arrange");
});

test("/recaps opens Replay under Insights and keeps kind and end", () => {
  assert.equal(
    follow("/recaps?kind=month&end=2026-11-30"),
    "/insights/replay?kind=month&end=2026-11-30",
  );
});

test("Friends ?view= opens the section's own page", () => {
  assert.match(follow("/friends?view=compare&period=month"), /^\/friends\/compare\?/);
  assert.match(follow("/friends?view=reviews"), /^\/friends\/reviews/);
  assert.equal(follow("/friends"), "/friends");
  assert.equal(follow("/friends?view=other"), "/friends?view=other");
});

test("every redirect is temporary for now", () => {
  assert.ok(LEGACY_REDIRECTS.every((r) => r.permanent === false));
});
