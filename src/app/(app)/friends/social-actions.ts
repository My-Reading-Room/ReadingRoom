"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { feedTargetColumns, parseComment, parseFeedTarget } from "@/lib/feed-social";
import { requireUser } from "@/utils/supabase/server";

export type SocialActionResult = { error?: string };

// Likes and comments show on the Friends feed and on group pages.
function refresh() {
  revalidatePath("/friends", "layout");
  revalidatePath("/groups", "layout");
}

// RLS decides who may like or comment (anyone who can see the item); these
// actions only validate the input and say what went wrong.

/** Like an item, or take your like back. */
export async function setLike(target: unknown, liked: boolean): Promise<SocialActionResult> {
  const t = parseFeedTarget(target);
  if (!t) return { error: "Unknown item." };
  const { supabase, claims } = await requireUser();
  const columns = feedTargetColumns(t);
  if (liked) {
    const { error } = await supabase.from("feed_likes").insert(columns);
    // 23505: already liked (say, from another tab), which is what was asked for.
    if (error && error.code !== "23505") return { error: "Could not like this." };
  } else {
    let query = supabase
      .from("feed_likes")
      .delete()
      .eq("user_id", claims.sub)
      .eq("target_kind", columns.target_kind);
    query = columns.post_id
      ? query.eq("post_id", columns.post_id)
      : query.eq("book_id", columns.book_id!);
    query = columns.session_id
      ? query.eq("session_id", columns.session_id)
      : query.is("session_id", null);
    query = columns.read_number
      ? query.eq("read_number", columns.read_number)
      : query.is("read_number", null);
    const { error } = await query;
    if (error) return { error: "Could not remove your like." };
  }
  refresh();
  return {};
}

export async function addComment(target: unknown, body: unknown): Promise<SocialActionResult> {
  const t = parseFeedTarget(target);
  if (!t) return { error: "Unknown item." };
  const parsed = parseComment(body);
  if ("error" in parsed) return { error: parsed.error };
  const { supabase } = await requireUser();
  const { error } = await supabase
    .from("feed_comments")
    .insert({ ...feedTargetColumns(t), body: parsed.body });
  if (error) return { error: "Could not post your comment." };
  refresh();
  return {};
}

/** Delete your comment, or any comment on your own item. */
export async function deleteComment(id: unknown): Promise<SocialActionResult> {
  const commentId = z.guid().safeParse(id);
  if (!commentId.success) return { error: "Unknown comment." };
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("feed_comments")
    .delete()
    .eq("id", commentId.data)
    .select("id");
  if (error || !data?.length) return { error: "Could not delete that comment." };
  refresh();
  return {};
}
