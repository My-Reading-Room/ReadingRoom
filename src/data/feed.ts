import "server-only";

import type { FeedBook } from "@/components/FeedEventList";
import { decodeFeedCursor, encodeFeedCursor } from "@/lib/feed-cursor";
import type { FeedSocial } from "@/lib/feed-social";
import {
  FEED_PAGE,
  feedPageFromRows,
  type FeedEvent,
  type FeedEventKind,
  type FeedRow,
} from "@/lib/friend-feed";
import type { ProfileInput } from "@/lib/types";
import { localClockOf, localToday } from "@/utils/local-today";
import { requireUser } from "@/utils/supabase/server";

import { getFeedSocial } from "./feed-social";
import { getFriendsFeedData } from "./friends";
import { getGroup, getMyFriends } from "./groups";

export type FeedType = FeedEventKind | "all";

/** Who a feed is about: you and your friends, or a group's members. */
export type FeedInputs = {
  me: string;
  groupId: string | null;
  readerIds: string[];
  profiles: ProfileInput[];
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
    openIds: [data.me, ...data.friendIds],
  };
}

/** The friends feed's inputs, or a group's if `groupId` is set (null when you aren't a member). */
export async function getFeedInputs(groupId: string | null = null): Promise<FeedInputs | null> {
  if (!groupId) return friendsFeedInputs(await getFriendsFeedData());
  const { claims } = await requireUser();
  const [group, friends] = await Promise.all([getGroup(groupId), getMyFriends()]);
  if (!group) return null;
  const friendIds = new Set(friends.map((f) => f.id));
  return {
    me: claims.sub,
    groupId,
    readerIds: group.members.map((m) => m.id),
    profiles: group.members.map((m) => ({ id: m.id, display_name: m.name, avatar: m.avatar })),
    openIds: [claims.sub, ...group.members.map((m) => m.id).filter((id) => friendIds.has(id))],
  };
}

/**
 * The page of the feed after `cursor` (an opaque string; null or invalid
 * starts at the newest). feed_events() returns only what this page can need,
 * books' titles and covers included, so no one's library is loaded.
 */
export async function getFeedPage(
  inputs: FeedInputs,
  { type = "all", cursor = null }: { type?: FeedType; cursor?: string | null } = {},
): Promise<FeedPage> {
  const after = decodeFeedCursor(cursor);
  const { supabase } = await requireUser();
  const today = await localToday();
  const { data, error } = await supabase.rpc("feed_events", {
    p_through: after?.date ?? today,
    p_limit: FEED_PAGE,
    ...(type === "all" ? {} : { p_kind: type }),
    ...(inputs.groupId ? { p_group: inputs.groupId } : {}),
  });
  if (error) throw new Error("Could not load the feed.");
  const rows = (data ?? []) as FeedRow[];

  const feed = feedPageFromRows({
    rows,
    viewerId: inputs.me,
    readerIds: inputs.readerIds,
    profiles: inputs.profiles,
    today,
    type,
    after,
    clockOf: await localClockOf(),
  });
  const ids = new Set(feed.events.map((e) => e.bookId).filter((id): id is string => Boolean(id)));
  const books = new Map<string, FeedBook>();
  for (const r of rows) {
    if (ids.has(r.user_book_id) && !books.has(r.user_book_id)) {
      books.set(r.user_book_id, {
        id: r.user_book_id,
        title: r.title ?? "",
        author: r.author ?? null,
        cover_url: r.cover_url ?? null,
      });
    }
  }
  const social = await getFeedSocial([...ids]);
  return {
    events: feed.events,
    books: [...books.values()],
    social: [...social],
    nextCursor: feed.nextCursor ? encodeFeedCursor(feed.nextCursor) : null,
  };
}
