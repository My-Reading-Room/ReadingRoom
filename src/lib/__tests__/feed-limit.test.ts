// The feed's length limit: one maximum for the friends and group feeds, and no
// "Show older" past it (it used to reload the same 500 events forever, #87).
import { test } from "vitest";
import assert from "node:assert/strict";

import { FEED_MAX, FEED_PAGE, feedLimit, friendActivityFeed } from "@/lib/friend-feed";

// FEED_MAX + 40 sessions by the viewer, one a day.
const many = Array.from({ length: FEED_MAX + 40 }, (_, i) => ({
  id: `s${i}`,
  user_id: "me",
  user_book_id: "b",
  session_date: new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10),
  duration_minutes: 20,
}));
const options = {
  viewerId: "me",
  books: [{ id: "b", user_id: "me", title: "Long read", status: "reading" }],
  sessions: many,
  type: "session" as const,
};

test("?limit= is clamped to one page through the maximum", () => {
  assert.equal(feedLimit(undefined), FEED_PAGE);
  assert.equal(feedLimit("abc"), FEED_PAGE);
  assert.equal(feedLimit("5"), FEED_PAGE);
  assert.equal(feedLimit("90"), 90);
  assert.equal(feedLimit(String(FEED_MAX + 100)), FEED_MAX);
});

test("below the maximum there is more to show, and no limit note", () => {
  const feed = friendActivityFeed({ ...options, limit: FEED_MAX - FEED_PAGE });
  assert.equal(feed.events.length, FEED_MAX - FEED_PAGE);
  assert.equal(feed.hasMore, true);
  assert.equal(feed.capped, false);
});

test("at the maximum, no more 'Show older'; the feed says it is capped", () => {
  for (const limit of [FEED_MAX, FEED_MAX + FEED_PAGE, 10_000]) {
    const feed = friendActivityFeed({ ...options, limit });
    assert.equal(feed.events.length, FEED_MAX);
    assert.equal(feed.hasMore, false);
    assert.equal(feed.capped, true);
  }
});

test("a feed that fits is neither capped nor has more", () => {
  const feed = friendActivityFeed({ ...options, sessions: many.slice(0, 10), limit: FEED_MAX });
  assert.equal(feed.hasMore, false);
  assert.equal(feed.capped, false);
});
