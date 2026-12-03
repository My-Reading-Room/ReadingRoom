import "server-only";

import { requireUser } from "@/utils/supabase/server";
import type { Reaction, Comment } from "@/app/(app)/friends/FeedInteractions";

/** Bounded, owner-policy-filtered read: RLS, not this function, decides event access. */
export async function readFeedInteractions(eventKeys: string[]) {
  const { supabase } = await requireUser();
  const unique = [...new Set(eventKeys.filter(Boolean))].slice(0, 500);
  const reactions: Reaction[] = [];
  const comments: Comment[] = [];
  let error = false;
  for (let i = 0; i < unique.length; i += 35) {
    const batch = unique.slice(i, i + 35);
    const [r, c] = await Promise.all([
      supabase.from("feed_reactions").select("event_key,user_id,emoji").in("event_key", batch).limit(1000),
      supabase.from("feed_comments").select("id,event_key,user_id,body,created_at,updated_at").in("event_key", batch)
        .order("created_at", { ascending: true }).limit(1000),
    ]);
    if (r.error || c.error) { error = true; continue; }
    reactions.push(...(r.data ?? []));
    comments.push(...(c.data ?? []));
  }
  return { reactions, comments, error };
}
