// Cursor paging (#87): reading the feed a page at a time, with only the
// sessions feed_sessions() returns, gives exactly the full feed: same events,
// same order, nothing skipped or repeated.
import { test } from "vitest";
import assert from "node:assert/strict";

import { decodeFeedCursor, encodeFeedCursor } from "@/lib/feed-cursor";
import { friendActivityFeed, type FeedCursor, type FeedEventKind } from "@/lib/friend-feed";
import type { BookInput, SessionInput } from "@/lib/types";

// A small fixed pseudo-random sequence, so the data is varied but repeatable.
let seed = 7;
const rand = (n: number) => (((seed = (seed * 48271) % 2147483647) % n) + n) % n;
const day = (i: number) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);

const readers = ["me", "bob", "cy", "dee"];
const books: BookInput[] = readers.flatMap((r, ri) =>
  Array.from({ length: 6 }, (_, bi) => {
    const start = rand(40);
    const finished = rand(2) === 0;
    return {
      id: `${r}-b${bi}`,
      user_id: r,
      title: `Book ${ri}.${bi}`,
      status: finished ? "finished" : "reading",
      started_on: day(start),
      finished_on: finished ? day(start + rand(10)) : null,
    };
  }),
);
// Many sessions share a day and often a time, across readers: the hard cases for a cursor.
const sessions: SessionInput[] = Array.from({ length: 160 }, (_, i) => {
  const book = books[rand(books.length)];
  return {
    id: `s${String(i).padStart(3, "0")}`,
    user_id: book.user_id,
    user_book_id: book.id,
    session_date: day(rand(45)),
    start_local_time: rand(3) === 0 ? null : `${String(18 + rand(3)).padStart(2, "0")}:00`,
    duration_minutes: 10 + rand(50),
  };
});

const base = { viewerId: "me", acceptedFriendIds: ["bob", "cy", "dee"], books, today: day(60) };

/** feed_sessions() in TypeScript: the cursor's day plus the newest limit + 1 before it, whole days. */
function feedSessions(through: string, limit: number) {
  const before = sessions
    .filter((s) => String(s.session_date) < through)
    .sort((a, b) => String(b.session_date).localeCompare(String(a.session_date)));
  const floor = before.length > limit ? String(before[limit].session_date) : null;
  return sessions.filter(
    (s) => String(s.session_date) <= through && (!floor || String(s.session_date) >= floor),
  );
}

function readPaged(type: FeedEventKind | "all", limit: number) {
  const ids: string[] = [];
  let cursor: string | null = null;
  for (let pages = 0; pages < 1000; pages++) {
    const after: FeedCursor | null = decodeFeedCursor(cursor);
    const page = friendActivityFeed({
      ...base,
      type,
      limit,
      after,
      sessions:
        type === "all" || type === "session" ? feedSessions(after?.date ?? base.today, limit) : [],
    });
    ids.push(...page.events.map((e) => e.id));
    if (!page.nextCursor) return ids;
    cursor = encodeFeedCursor(page.nextCursor);
  }
  throw new Error("paging never ended");
}

for (const type of ["all", "session", "started", "finished"] as const) {
  for (const limit of [1, 7, 30]) {
    test(`paging "${type}" ${limit} at a time matches the full feed`, () => {
      const full = friendActivityFeed({ ...base, type, sessions, limit: 500 }).events.map(
        (e) => e.id,
      );
      assert.ok(full.length > 0 && full.length < 500);
      const paged = readPaged(type, limit);
      assert.equal(new Set(paged).size, paged.length, "no event appears twice");
      assert.deepEqual(paged, full);
    });
  }
}

test("a cursor survives the round trip; tampered or foreign strings are rejected", () => {
  const cursor: FeedCursor = {
    date: "2026-01-05",
    localTime: "19:00",
    kind: "session",
    ownerId: "bob",
    id: "session:x",
  };
  assert.deepEqual(decodeFeedCursor(encodeFeedCursor(cursor)), cursor);
  const bad = [
    "",
    "not base64 json",
    Buffer.from(JSON.stringify({ ...cursor, kind: "deleted" })).toString("base64url"),
    Buffer.from(JSON.stringify({ ...cursor, date: "2026-13-40" })).toString("base64url"),
    Buffer.from(JSON.stringify({ ...cursor, extra: 1 })).toString("base64url"),
    "x".repeat(601),
    42,
  ];
  for (const value of bad) assert.equal(decodeFeedCursor(value), null, String(value).slice(0, 40));
});
