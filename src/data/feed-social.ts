import "server-only";

import { groupFeedSocial, type FeedSocial } from "@/lib/feed-social";
import { localDateOf } from "@/utils/local-today";
import { requireUser } from "@/utils/supabase/server";

/**
 * Likes and comments on these books' feed items and these group posts, keyed
 * by feedTargetKey. Only items the viewer can see.
 */
export async function getFeedSocial(
  bookIds: string[],
  postIds: string[] = [],
): Promise<Map<string, FeedSocial>> {
  const books = [...new Set(bookIds)];
  const posts = [...new Set(postIds)];
  if (!books.length && !posts.length) return new Map();
  const { supabase, claims } = await requireUser();
  const { data, error } = await supabase.rpc("feed_social", {
    p_book_ids: books,
    p_post_ids: posts,
  });
  if (error) throw new Error("Could not load likes and comments.");
  return groupFeedSocial(
    (data ?? {}) as Parameters<typeof groupFeedSocial>[0],
    claims.sub,
    await localDateOf(),
  );
}
