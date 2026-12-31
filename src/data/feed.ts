import "server-only";

import type { FeedBook } from "@/components/FeedEventList";
import { decodeFeedCursor, encodeFeedCursor } from "@/lib/feed-cursor";
import type { FeedSocial } from "@/lib/feed-social";
import {
  FEED_PAGE,
  friendActivityFeed,
  type FeedEvent,
  type FeedEventKind,
} from "@/lib/friend-feed";
import type { BookInput, ProfileInput } from "@/lib/types";
import { localToday } from "@/utils/local-today";
import { requireUser } from "@/utils/supabase/server";

import { getFeedSocial } from "./feed-social";
import { getFriendsFeedData } from "./friends";
import { getGroup, getMyFriends } from "./groups";

export type FeedType = FeedEventKind | "all";

/** Who a feed is about and their books: you and your friends, or a group's members. */
export type FeedInputs = {
  me: string;
  groupId: string | null;
  readerIds: string[];
  profiles: ProfileInput[];
  books: BookInput[];
  /** Readers whose book pages the viewer may open (themselves and friends). */
  openIds: string[];
};

/** One page of a feed, shaped for the browser: no raw rows beyond what it shows. */
export type FeedPage = {
  events: FeedEvent[];
  books: FeedBook[];
  /** Likes and comments by feedTargetKey. */
  social: [string, FeedSocial][];
  /** Opaque; pass back for the next page. Null on the last page. */
  nextCursor: string | null;
};

/** The friends feed's inputs from getFriendsFeedData() (the Friends page also uses its rows). */
export function friendsFeedInputs(
  data: Awaited<ReturnType<typeof getFriendsFeedData>>,
): FeedInputs {
  return {
    me: data.me,
    groupId: null,
    readerIds: [data.me, ...data.friendIds],
    profiles: data.profiles,
    books: data.books,
    openIds: [data.me, ...data.friendIds],
  };
}

/** The friends feed's inputs, or a group's if `groupId` is set (null when you aren't a member). */
export async function getFeedInputs(groupId: string | null = null): Promise<FeedInputs | null> {
  if (!groupId) return friendsFeedInputs(await getFriendsFeedData());
  const { supabase, claims } = await requireUser();
  const [group, friends, books] = await Promise.all([
    getGroup(groupId),
    getMyFriends(),
    supabase.rpc("reading_group_feed_books", { p_group: groupId }),
  ]);
  if (!group) return null;
  if (books.error) throw new Error("Could not load the group's activity.");
  const friendIds = new Set(friends.map((f) => f.id));
  return {
    me: claims.sub,
    groupId,
    readerIds: group.members.map((m) => m.id),
    profiles: group.members.map((m) => ({ id: m.id, display_name: m.name, avatar: m.avatar })),
    books: (books.data ?? []) as BookInput[],
    openIds: [claims.sub, ...group.members.map((m) => m.id).filter((id) => friendIds.has(id))],
  };
}

/**
 * The page of the feed after `cursor` (an opaque string; null or invalid
 * starts at the newest). Sessions come from feed_sessions(), which returns
 * only what this page can need; started and finished events come from books.
 */
export async function getFeedPage(
  inputs: FeedInputs,
  { type = "all", cursor = null }: { type?: FeedType; cursor?: string | null } = {},
): Promise<FeedPage> {
  const after = decodeFeedCursor(cursor);
  const { supabase } = await requireUser();
  const today = await localToday();
  const needSessions = type === "all" || type === "session";
  const { data: sessions, error } = needSessions
    ? await supabase.rpc("feed_sessions", {
        p_through: after?.date ?? today,
        p_limit: FEED_PAGE,
        ...(inputs.groupId ? { p_group: inputs.groupId } : {}),
      })
    : { data: [], error: null };
  if (error) throw new Error("Could not load the feed.");

  const feed = friendActivityFeed({
    viewerId: inputs.me,
    acceptedFriendIds: inputs.readerIds,
    profiles: inputs.profiles,
    books: inputs.books,
    sessions: sessions ?? [],
    today,
    limit: FEED_PAGE,
    type,
    after,
  });
  const ids = new Set(feed.events.map((e) => e.bookId).filter((id): id is string => Boolean(id)));
  const books = inputs.books
    .filter((b): b is BookInput & { id: string } => Boolean(b.id && ids.has(b.id)))
    .map((b) => ({
      id: b.id,
      title: b.title ?? "",
      author: b.author ?? null,
      cover_url: b.cover_url ?? null,
    }));
  const social = await getFeedSocial([...ids]);
  return {
    events: feed.events,
    books,
    social: [...social],
    nextCursor: feed.nextCursor ? encodeFeedCursor(feed.nextCursor) : null,
  };
}
