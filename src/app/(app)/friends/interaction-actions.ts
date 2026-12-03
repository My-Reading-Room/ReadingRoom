"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { feedEventKey, validFeedEmoji, type FeedEventRef } from "@/lib/feed-interactions";
import { requireUser } from "@/utils/supabase/server";

const referenceSchema = z.object({
  eventKey: z.string().min(9).max(110),
  ownerId: z.guid(), bookId: z.guid(), kind: z.enum(["started", "session", "finished", "review"]),
  readNumber: z.number().int().min(1).max(10000),
  sessionId: z.guid().nullable(),
});
function checkRef(value: FeedEventRef) {
  const parsed = referenceSchema.safeParse(value);
  return parsed.success && feedEventKey(parsed.data.kind, parsed.data.bookId, parsed.data.readNumber, parsed.data.sessionId) === parsed.data.eventKey ? parsed.data : null;
}
const errorState = { error: "That activity is unavailable or no longer shared with you." };

export async function toggleFeedReaction(value: FeedEventRef, rawEmoji: string): Promise<{ error?: string }> {
  const ref = checkRef(value);
  const emoji = rawEmoji.trim();
  if (!ref || !validFeedEmoji(emoji)) return { error: "Choose a valid emoji." };
  const { supabase, claims } = await requireUser();
  const existing = await supabase.from("feed_reactions").select("event_key")
    .eq("event_key", ref.eventKey).eq("user_id", claims.sub).eq("emoji", emoji).maybeSingle();
  if (existing.error) return errorState;
  if (existing.data) {
    const removed = await supabase.from("feed_reactions").delete().eq("event_key", ref.eventKey)
      .eq("user_id", claims.sub).eq("emoji", emoji);
    if (removed.error) return errorState;
  } else {
    const inserted = await supabase.from("feed_reactions").insert({
      event_key: ref.eventKey, event_kind: ref.kind, owner_id: ref.ownerId, book_id: ref.bookId,
      read_number: ref.readNumber, session_id: ref.sessionId, user_id: claims.sub, emoji,
    });
    if (inserted.error) return errorState;
  }
  revalidatePath("/friends");
  return {};
}

export async function editFeedComment(value: FeedEventRef, operation: "add" | "edit" | "delete", body = "", commentId = ""): Promise<{ error?: string }> {
  const ref = checkRef(value);
  if (!ref || !["add", "edit", "delete"].includes(operation)) return errorState;
  const clean = body.trim();
  if (operation !== "delete" && (clean.length < 1 || clean.length > 500)) return { error: "Comments must contain 1–500 characters." };
  const { supabase, claims } = await requireUser();
  if (operation === "add") {
    const result = await supabase.from("feed_comments").insert({
      event_key: ref.eventKey, event_kind: ref.kind, owner_id: ref.ownerId, book_id: ref.bookId,
      read_number: ref.readNumber, session_id: ref.sessionId, user_id: claims.sub, body: clean,
    });
    if (result.error) return { error: result.error.code === "P0001" ? "Too many comments. Try again shortly." : errorState.error };
  } else {
    if (!z.guid().safeParse(commentId).success) return errorState;
    const result = operation === "delete"
      ? await supabase.from("feed_comments").delete().eq("id", commentId).eq("user_id", claims.sub).select("id").maybeSingle()
      : await supabase.from("feed_comments").update({ body: clean, updated_at: new Date().toISOString() }).eq("id", commentId).eq("user_id", claims.sub).select("id").maybeSingle();
    if (result.error || !result.data) return errorState;
  }
  revalidatePath("/friends");
  return {};
}
