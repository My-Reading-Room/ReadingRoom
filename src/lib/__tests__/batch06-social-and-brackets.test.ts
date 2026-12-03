import assert from "node:assert/strict";
import { test } from "vitest";

import { isAcceptedFriend } from "@/lib/friendship";
import { feedEventKey, validFeedEmoji } from "@/lib/feed-interactions";

test("Activity identities are stable across dates and session IDs are canonical", () => {
  assert.equal(feedEventKey("finished", "book", 2), "finished:book:2");
  assert.equal(feedEventKey("started", "book", 1), "started:book:1");
  assert.equal(feedEventKey("review", "book", 1), "review:book:1");
  assert.equal(feedEventKey("session", "book", 1, "session-id"), "session:session-id");
  assert.equal(feedEventKey("session", "book", 1), "");
});

test("Only accepted friends can interact; old share levels have no authorizing role", () => {
  assert.equal(isAcceptedFriend("viewer", "owner", []), false);
  assert.equal(isAcceptedFriend("viewer", "viewer", []), true);
  assert.equal(isAcceptedFriend("viewer", "owner", ["owner"]), true);
});

test("Custom reactions reject prose and accept single- and multi-codepoint emojis", () => {
  assert.equal(validFeedEmoji("❤️"), true);
  assert.equal(validFeedEmoji("👍🏽"), true);
  assert.equal(validFeedEmoji("🏳️‍🌈"), true);
  for (const input of ["Great", "♥hello", "abc", "", "💌💌💌💌💌💌💌💌💌💌"])
    assert.equal(validFeedEmoji(input), false);
});
