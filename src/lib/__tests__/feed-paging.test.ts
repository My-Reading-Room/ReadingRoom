// Cursor paging (#87): reading the feed a page at a time from feed_events()
// rows gives exactly the feed built from whole libraries: same events with the
// same details, same order, nothing skipped or repeated.
import { test } from "vitest";
import assert from "node:assert/strict";

import { decodeFeedCursor, encodeFeedCursor } from "@/lib/feed-cursor";
import {
  feedPageFromRows,
  friendActivityFeed,
  type FeedCursor,
  type FeedEventKind,
  type FeedRow,
} from "@/lib/friend-feed";
import { readingPasses } from "@/lib/reading-history";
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
    const book: BookInput = {
      id: `${r}-b${bi}`,
      user_id: r,
      title: `Book ${ri}.${bi}`,
      author: `Author ${ri}`,
      rating: rand(3) ? 1 + rand(5) : null,
      status: finished ? "finished" : "reading",
      started_on: day(start),
      finished_on: finished ? day(start + rand(10)) : null,
    };
    // Some books were reread: two passes in read_history.
    if (bi % 3 === 0)
      book.read_history = [
        { number: 1, status: "finished", started_on: day(start), finished_on: day(start + 3) },
        { number: 2, status: "reading", started_on: day(start + 5 + rand(10)) },
      ];
    return book;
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

// Every row feed_events() could return, as the database stores them.
const bookById = new Map(books.map((b) => [b.id, b]));
const allRows: FeedRow[] = [
  ...books.flatMap((b) =>
    readingPasses(b).flatMap((pass) => {
      const row = {
        user_id: String(b.user_id),
        user_book_id: String(b.id),
        local_time: null,
        session_id: null,
        read_number: pass.number,
        duration_minutes: null,
        activity_mode: null,
        title: b.title ?? null,
        author: b.author ?? null,
        cover_url: null,
        rating: b.rating == null ? null : Number(b.rating),
      };
      return [
        ...(pass.started_on ? [{ ...row, kind: "started", event_date: pass.started_on }] : []),
        ...(pass.status === "finished" && pass.finished_on
          ? [{ ...row, kind: "finished", event_date: pass.finished_on }]
          : []),
      ];
    }),
  ),
  ...sessions.map((s) => {
    const b = bookById.get(String(s.user_book_id))!;
    return {
      kind: "session",
      event_date: String(s.session_date),
      local_time: s.start_local_time ? `${s.start_local_time}:00` : null,
      user_id: String(s.user_id),
      user_book_id: String(s.user_book_id),
      session_id: String(s.id),
      read_number: 1,
      duration_minutes: Number(s.duration_minutes),
      activity_mode: "reading",
      title: b.title ?? null,
      author: b.author ?? null,
      cover_url: null,
      rating: b.rating == null ? null : Number(b.rating),
    };
  }),
];

/** feed_events() in TypeScript: the cursor's day plus the newest limit + 1 before it, whole days. */
function feedEvents(through: string, limit: number, kind: FeedEventKind | "all") {
  const rows = allRows.filter((r) => kind === "all" || r.kind === kind);
  const before = rows
    .filter((r) => r.event_date < through)
    .sort((a, b) => b.event_date.localeCompare(a.event_date));
  const floor = before.length > limit ? before[limit].event_date : null;
  return rows.filter((r) => r.event_date <= through && (!floor || r.event_date >= floor));
}

function readPaged(type: FeedEventKind | "all", limit: number) {
  const events: unknown[] = [];
  let cursor: string | null = null;
  for (let pages = 0; pages < 1000; pages++) {
    const after: FeedCursor | null = decodeFeedCursor(cursor);
    const page = feedPageFromRows({
      rows: feedEvents(after?.date ?? base.today, limit, type),
      viewerId: "me",
      readerIds: readers,
      profiles: [],
      today: base.today,
      type,
      limit,
      after,
    });
    events.push(...page.events);
    if (!page.nextCursor) return events;
    cursor = encodeFeedCursor(page.nextCursor);
  }
  throw new Error("paging never ended");
}

for (const type of ["all", "session", "started", "finished"] as const) {
  for (const limit of [1, 7, 30]) {
    test(`paging "${type}" ${limit} at a time matches the full feed`, () => {
      const full = friendActivityFeed({ ...base, type, sessions, limit: 500 }).events;
      assert.ok(full.length > 0 && full.length < 500);
      const paged = readPaged(type, limit);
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
