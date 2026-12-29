"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { parseReview } from "@/lib/book-review";
import { requireUser } from "@/utils/supabase/server";

export type ReviewActionState = { error?: string; message?: string };

function refresh(bookId: string) {
  revalidatePath(`/books/${bookId}`);
  revalidatePath("/friends", "layout");
}

/** Write or replace your review of one of your books. */
export async function saveReview(
  _prev: ReviewActionState,
  form: FormData,
): Promise<ReviewActionState> {
  const bookId = z.guid().safeParse(form.get("bookId"));
  if (!bookId.success) return { error: "Unknown book." };
  const parsed = parseReview({
    body: form.get("body"),
    visibility: form.get("visibility"),
    spoiler: form.get("spoiler"),
  });
  if ("error" in parsed) return { error: parsed.error };
  const { supabase, claims } = await requireUser();
  // RLS also refuses a review of someone else's book; this gives a clear message.
  const { data: book } = await supabase
    .from("user_books")
    .select("id")
    .eq("id", bookId.data)
    .eq("user_id", claims.sub)
    .maybeSingle();
  if (!book) return { error: "You can only review books in your own library." };
  const { error } = await supabase
    .from("book_reviews")
    .upsert(
      { book_id: book.id, user_id: claims.sub, ...parsed.review! },
      { onConflict: "book_id" },
    );
  if (error) return { error: "Could not save your review." };
  refresh(book.id);
  return {
    message:
      parsed.review!.visibility === "friends"
        ? "Review saved and shared with your friends."
        : "Review saved. Only you can see it.",
  };
}

export async function deleteReview(bookId: string): Promise<ReviewActionState> {
  if (!z.guid().safeParse(bookId).success) return { error: "Unknown book." };
  const { supabase, claims } = await requireUser();
  const { error } = await supabase
    .from("book_reviews")
    .delete()
    .eq("book_id", bookId)
    .eq("user_id", claims.sub);
  if (error) return { error: "Could not delete your review." };
  refresh(bookId);
  return { message: "Review deleted." };
}
