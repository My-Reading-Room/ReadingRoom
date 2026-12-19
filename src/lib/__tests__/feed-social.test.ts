import { describe, expect, test } from "vitest";

import {
  COMMENT_MAX,
  feedTargetColumns,
  feedTargetKey,
  feedTargetOf,
  groupFeedSocial,
  parseComment,
  parseFeedTarget,
  type FeedTarget,
} from "@/lib/feed-social";

const BOOK = "aaaaaaaa-1111-4000-8000-000000000001";
const SESSION = "aaaaaaaa-2222-4000-8000-000000000001";
const ME = "aaaaaaaa-0000-4000-8000-000000000001";
const FRIEND = "bbbbbbbb-0000-4000-8000-000000000002";

const row = (t: FeedTarget, user_id: string, name: string | null) => ({
  ...feedTargetColumns(t),
  user_id,
  name,
});

describe("feed targets", () => {
  test("a feed event maps to its source", () => {
    expect(feedTargetOf({ kind: "session", bookId: BOOK, sessionId: SESSION })).toEqual({
      kind: "session",
      bookId: BOOK,
      sessionId: SESSION,
    });
    expect(feedTargetOf({ kind: "finished", bookId: BOOK, readNumber: 2 })).toEqual({
      kind: "finished",
      bookId: BOOK,
      readNumber: 2,
    });
    expect(feedTargetOf({ kind: "started", bookId: BOOK })).toMatchObject({ readNumber: 1 });
  });
  test("an event without a book or session id can't carry likes", () => {
    expect(feedTargetOf({ kind: "session", bookId: BOOK, sessionId: "" })).toBeNull();
    expect(feedTargetOf({ kind: "started", bookId: null })).toBeNull();
  });
  test("columns follow the table's target rule", () => {
    expect(feedTargetColumns({ kind: "review", bookId: BOOK })).toEqual({
      target_kind: "review",
      book_id: BOOK,
      session_id: null,
      review_id: BOOK,
      read_number: null,
      post_id: null,
    });
  });
  test("a group post has a post id and no book", () => {
    expect(feedTargetColumns({ kind: "group_post", postId: SESSION })).toEqual({
      target_kind: "group_post",
      book_id: null,
      post_id: SESSION,
      session_id: null,
      review_id: null,
      read_number: null,
    });
    expect(parseFeedTarget({ kind: "group_post", postId: SESSION })).not.toBeNull();
    expect(parseFeedTarget({ kind: "group_post", bookId: BOOK })).toBeNull();
  });
  test("only well-formed targets are accepted from the browser", () => {
    expect(parseFeedTarget({ kind: "started", bookId: BOOK, readNumber: 1 })).not.toBeNull();
    expect(parseFeedTarget({ kind: "started", bookId: BOOK, readNumber: 0 })).toBeNull();
    expect(parseFeedTarget({ kind: "session", bookId: BOOK })).toBeNull();
    expect(parseFeedTarget({ kind: "note", bookId: BOOK })).toBeNull();
    expect(parseFeedTarget({ kind: "review", bookId: "not-a-uuid" })).toBeNull();
  });
});

describe("groupFeedSocial", () => {
  const targets: FeedTarget[] = [
    { kind: "session", bookId: BOOK, sessionId: SESSION },
    { kind: "started", bookId: BOOK, readNumber: 1 },
    { kind: "finished", bookId: BOOK, readNumber: 2 },
    { kind: "review", bookId: BOOK },
    { kind: "group_post", postId: SESSION },
  ];
  test("rows land under the same key the feed looks up", () => {
    const grouped = groupFeedSocial({ likes: targets.map((t) => row(t, FRIEND, "Ben")) }, ME);
    for (const t of targets) expect(grouped.get(feedTargetKey(t))?.likes).toHaveLength(1);
    expect(grouped.size).toBe(5);
  });
  test("the viewer is You; a missing name is Reader", () => {
    const t = targets[1];
    const grouped = groupFeedSocial(
      {
        likes: [row(t, ME, "Chris"), row(t, FRIEND, null)],
        comments: [
          { ...row(t, FRIEND, "Ben"), id: "c1", body: "Nice", created_at: "2026-12-18T10:00:00Z" },
        ],
      },
      ME,
    );
    const social = grouped.get(feedTargetKey(t))!;
    expect(social.likes.map((l) => l.name)).toEqual(["You", "Reader"]);
    expect(social.comments[0]).toMatchObject({ id: "c1", name: "Ben", body: "Nice" });
  });
  test("comment dates use the reader's local date when given", () => {
    const t = targets[0];
    const comment = {
      ...row(t, FRIEND, "Ben"),
      id: "c1",
      body: "Late",
      created_at: "2026-12-19T03:00:00Z",
    };
    expect(
      groupFeedSocial({ comments: [comment] }, ME).get(feedTargetKey(t))!.comments[0].date,
    ).toBe("2026-12-19");
    const evening = groupFeedSocial({ comments: [comment] }, ME, () => "2026-12-18");
    expect(evening.get(feedTargetKey(t))!.comments[0].date).toBe("2026-12-18");
  });
});

describe("parseComment", () => {
  test("trims, and refuses blank or overlong comments", () => {
    expect(parseComment("  Hi ")).toEqual({ body: "Hi" });
    expect(parseComment("   ")).toHaveProperty("error");
    expect(parseComment(null)).toHaveProperty("error");
    expect(parseComment("x".repeat(COMMENT_MAX + 1))).toHaveProperty("error");
  });
});
