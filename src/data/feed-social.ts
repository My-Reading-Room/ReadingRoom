import "server-only";

import { groupFeedSocial, type FeedSocial } from "@/lib/feed-social";
import { requireUser } from "@/utils/supabase/server";

/** Likes and comments on these books' feed items, keyed by feedTargetKey. Only items the viewer can see. */
export async function getFeedSocial(bookIds: string[]): Promise<Map<string, FeedSocial>> {
  const ids = [...new Set(bookIds)];
  if (!ids.length) return new Map();
  const { supabase, claims } = await requireUser();
  const { data, error } = await supabase.rpc("feed_social", { p_book_ids: ids });
  if (error) throw new Error("Could not load likes and comments.");
  return groupFeedSocial((data ?? {}) as Parameters<typeof groupFeedSocial>[0], claims.sub);
}
