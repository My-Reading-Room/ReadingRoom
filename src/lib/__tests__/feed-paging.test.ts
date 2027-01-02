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
    // Some were put on the want-to-read list in the app; others were imported or dated later.
    if (bi % 2 === 0) {
      book.tbr_added_on = day(start);
      book.created_at = `${day(start + (bi === 4 ? 9 : 0))}T19:30:00Z`;
      if (ri === 3) book.goodreads_added_on = day(start);
    }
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

const clockOf = (t: string) => ({ date: t.slice(0, 10), time: t.slice(11, 16) });
const base = {
  clockOf,
  viewerId: "me",
  acceptedFriendIds: ["bob", "cy", "dee"],
  books,
  today: day(60),
};

// Every row feed_events() could return, as the database stores them.
const bookById = new Map(books.map((b) => [b.id, b]));
// A start's or finish's time from that day's timed sessions, as feed_events() works it out.
const timeOn = (bookId: unknown, date: string, pass: number, end: boolean) => {
  const times = sessions
    .filter(
      (s) =>
        s.user_book_id === bookId && s.session_date === date && s.start_local_time && pass === 1,
    )
    .map((s) => {
      const [h, m] = String(s.start_local_time).split(":").map(Number);
      return Math.min(1439, h * 60 + m + (end ? Number(s.duration_minutes) : 0));
    });
  if (!times.length) return null;
  const at = end ? Math.max(...times) : Math.min(...times);
  return `${String(Math.floor(at / 60)).padStart(2, "0")}:${String(at % 60).padStart(2, "0")}:00`;
};
const allRows: FeedRow[] = [
  ...books
    .filter((b) => b.tbr_added_on && !b.goodreads_added_on && !String(b.id).endsWith("b4"))
    .map((b) => ({
      kind: "added",
      event_date: String(b.tbr_added_on),
      local_time: null,
      noted_at: String(b.created_at),
      user_id: String(b.user_id),
      user_book_id: String(b.id),
      session_id: null,
      read_number: null,
      duration_minutes: null,
      activity_mode: null,
      title: b.title ?? null,
      author: b.author ?? null,
      cover_url: null,
      rating: null,
    })),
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
        ...(pass.started_on
          ? [
              {
                ...row,
                kind: "started",
                event_date: pass.started_on,
                local_time: timeOn(b.id, pass.started_on, pass.number, false),
              },
            ]
          : []),
        ...(pass.status === "finished" && pass.finished_on
          ? [
              {
                ...row,
                kind: "finished",
                event_date: pass.finished_on,
                local_time: timeOn(b.id, pass.finished_on, pass.number, true),
              },
            ]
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
      clockOf,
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

for (const type of ["all", "session", "started", "finished", "added"] as const) {
  for (const limit of [1, 7, 30]) {
    test(`paging "${type}" ${limit} at a time matches the full feed`, () => {
      const full = friendActivityFeed({ ...base, type, sessions, limit: 500 }).events;
      assert.ok(full.length > 0 && full.length < 500);
      const paged = readPaged(type, limit);
      assert.deepEqual(paged, full);
    });
  }
}

test("starts and finishes sit at their real place in the day", () => {
  const book: BookInput = {
    id: "b",
    user_id: "me",
    title: "B",
    read_history: [
      { number: 1, status: "finished", started_on: "2026-01-02", finished_on: "2026-01-02" },
    ],
  };
  const other: BookInput = { id: "o", user_id: "bob", title: "O", status: "tbr" };
  const at = (id: string, user: string, bookId: string, time: string, minutes: number) => ({
    id,
    user_id: user,
    user_book_id: bookId,
    session_date: "2026-01-02",
    start_local_time: time,
    duration_minutes: minutes,
  });
  const order = (books: BookInput[], minutes = 30) =>
    friendActivityFeed({
      ...base,
      books,
      sessions: [
        at("am", "me", "b", "08:00", 20),
        at("noon", "bob", "o", "12:00", 15),
        at("pm", "me", "b", "21:00", minutes),
      ],
    }).events.map((e) => `${e.kind}@${e.localTime}`);
  assert.deepEqual(order([book, other]), [
    "finished@21:30",
    "session@21:00",
    "session@12:00",
    "session@08:00",
    "started@08:00",
  ]);
  assert.equal(order([book, other], 600)[0], "finished@23:59");
  const saved = {
    ...(book.read_history as object[])[0],
    finished_local_time: "22:05",
    finished_time_zone: "UTC",
  };
  assert.equal(order([{ ...book, read_history: [saved] }, other])[0], "finished@22:05");
});

test("a noted time counts only on the event's own day", () => {
  const row: FeedRow = {
    ...allRows.find((r) => r.kind === "started")!,
    event_date: "2026-01-02",
    local_time: null,
  };
  const time = (noted_at: string | null, local_time: string | null = null) =>
    feedPageFromRows({
      rows: [{ ...row, noted_at, local_time }],
      viewerId: "me",
      readerIds: readers,
      profiles: [],
      today: base.today,
      clockOf,
    }).events[0].localTime;
  assert.equal(time("2026-01-02T09:15:00Z"), "09:15");
  assert.equal(time("2026-01-03T01:15:00Z"), undefined);
  assert.equal(time(null), undefined);
  assert.equal(time("2026-01-02T09:15:00Z", "07:00:00"), "07:00");
});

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
