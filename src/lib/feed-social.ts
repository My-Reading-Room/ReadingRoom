// Likes and comments on feed items. A feed item isn't a row: it's a session,
// a started or finished reading pass, a review or a group post, so a like or
// comment points at it by that source (see the feed_likes migration).

import { z } from "zod";

import type { FeedEvent } from "./friend-feed";

export const COMMENT_MAX = 1000;

export type FeedTarget =
  | { kind: "session"; bookId: string; sessionId: string }
  | { kind: "started" | "finished"; bookId: string; readNumber: number }
  | { kind: "review"; bookId: string }
  | { kind: "group_post"; postId: string };

export type FeedLike = { userId: string; name: string };
export type FeedComment = {
  id: string;
  userId: string;
  name: string;
  /** The commenter's chosen animal, or null for initials. */
  avatar: string | null;
  body: string;
  createdAt: string;
  /** The reader's local date it was written (YYYY-MM-DD). */
  date: string;
};
export type FeedSocial = { likes: FeedLike[]; comments: FeedComment[] };

export const EMPTY_SOCIAL: FeedSocial = { likes: [], comments: [] };

/** One string per item, for looking up its likes and comments. */
export function feedTargetKey(t: FeedTarget): string {
  if (t.kind === "group_post") return `group_post:${t.postId}:`;
  const ref = t.kind === "session" ? t.sessionId : t.kind === "review" ? "" : t.readNumber;
  return `${t.kind}:${t.bookId}:${ref}`;
}

/** The item a feed event is about, or null when it can't carry likes (a shelved book, or no session id). */
export function feedTargetOf(e: Pick<FeedEvent, "kind" | "bookId" | "sessionId" | "readNumber">) {
  if (!e.bookId || e.kind === "added") return null;
  if (e.kind === "session")
    return e.sessionId
      ? ({ kind: "session", bookId: e.bookId, sessionId: e.sessionId } as const)
      : null;
  return { kind: e.kind, bookId: e.bookId, readNumber: e.readNumber ?? 1 } as const;
}

/** The table columns that identify an item. */
export function feedTargetColumns(t: FeedTarget) {
  return {
    target_kind: t.kind,
    book_id: t.kind === "group_post" ? null : t.bookId,
    post_id: t.kind === "group_post" ? t.postId : null,
    session_id: t.kind === "session" ? t.sessionId : null,
    review_id: t.kind === "review" ? t.bookId : null,
    read_number: t.kind === "started" || t.kind === "finished" ? t.readNumber : null,
  };
}

const targetSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("session"), bookId: z.guid(), sessionId: z.guid() }),
  z.object({
    kind: z.enum(["started", "finished"]),
    bookId: z.guid(),
    readNumber: z.number().int().min(1).max(1000),
  }),
  z.object({ kind: z.literal("review"), bookId: z.guid() }),
  z.object({ kind: z.literal("group_post"), postId: z.guid() }),
]);

/** Validate a target sent from the browser. */
export function parseFeedTarget(value: unknown): FeedTarget | null {
  const parsed = targetSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function parseComment(body: unknown): { body: string } | { error: string } {
  const text = typeof body === "string" ? body.trim() : "";
  if (!text) return { error: "Write something first." };
  if (text.length > COMMENT_MAX)
    return { error: `Comments can be up to ${COMMENT_MAX.toLocaleString("en-US")} characters.` };
  return { body: text };
}

type Row = {
  target_kind: FeedTarget["kind"];
  book_id: string | null;
  post_id?: string | null;
  session_id: string | null;
  read_number: number | null;
  user_id: string;
  name: string | null;
  avatar?: string | null;
};

const rowKey = (r: Row) =>
  r.target_kind === "group_post"
    ? `group_post:${r.post_id}:`
    : `${r.target_kind}:${r.book_id}:${r.target_kind === "session" ? r.session_id : (r.read_number ?? "")}`;

/** Group feed_social()'s rows by item. The viewer shows as "You". */
export function groupFeedSocial(
  raw: { likes?: Row[]; comments?: (Row & { id: string; body: string; created_at: string })[] },
  viewerId: string,
  localDate: (timestamp: string) => string = (t) => t.slice(0, 10),
): Map<string, FeedSocial> {
  const out = new Map<string, FeedSocial>();
  const at = (key: string) => {
    let entry = out.get(key);
    if (!entry) out.set(key, (entry = { likes: [], comments: [] }));
    return entry;
  };
  const nameOf = (r: Row) => (r.user_id === viewerId ? "You" : r.name || "Reader");
  for (const r of raw.likes ?? []) at(rowKey(r)).likes.push({ userId: r.user_id, name: nameOf(r) });
  for (const r of raw.comments ?? [])
    at(rowKey(r)).comments.push({
      id: r.id,
      userId: r.user_id,
      name: nameOf(r),
      avatar: r.avatar ?? null,
      body: r.body,
      createdAt: r.created_at,
      date: localDate(r.created_at),
    });
  return out;
}
