"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/utils/supabase/server";

export async function saveBookReview(form: FormData) {
  const bookId = z.guid().safeParse(form.get("book"));
  if (!bookId.success) redirect("/library");
  const path = `/books/${bookId.data}`;
  const { supabase, claims } = await requireUser();
  const filter = () =>
    supabase
      .from("book_reviews")
      .select("published_at")
      .eq("user_id", claims.sub)
      .eq("book_id", bookId.data)
      .maybeSingle();
  const other = await filter();
  if (other.error) redirect(`${path}?tab=review&error=Could+not+load+your+review`);
  if (form.get("command") === "delete") {
    const { error } = await supabase
      .from("book_reviews")
      .delete()
      .eq("user_id", claims.sub)
      .eq("book_id", bookId.data);
    if (error) redirect(`${path}?tab=review&error=Could+not+delete+your+review`);
  } else {
    const body = String(form.get("body") ?? "").trim();
    const visibility = form.get("visibility");
    const rawRating = String(form.get("rating") ?? "");
    const rating = rawRating === "" ? null : Number(rawRating);
    if (
      !body ||
      body.length > 8000 ||
      (visibility !== "friends" && visibility !== "private") ||
      (rating != null && (!Number.isInteger(rating * 4) || rating < 0.25 || rating > 5))
    )
      redirect(`${path}?tab=review&error=Check+the+review+and+rating`);
    const now = new Date().toISOString();
    const { error } = await supabase.from("book_reviews").upsert({
      book_id: bookId.data,
      user_id: claims.sub,
      body,
      rating,
      spoiler: form.has("spoiler"),
      published_at: visibility === "friends" ? (other.data?.published_at ?? now) : null,
      updated_at: now,
    });
    if (error) redirect(`${path}?tab=review&error=Could+not+save+this+review`);
  }
  revalidatePath(path);
  revalidatePath("/friends");
  redirect(`${path}?tab=review&saved=Review+updated`);
}

type ReviewPreviewState = {
  error?: string;
  review?: { body: string; rating: number | null; spoiler: boolean };
};

export async function previewReviewExport(
  _: ReviewPreviewState,
  form: FormData,
): Promise<ReviewPreviewState> {
  const { supabase, claims } = await requireUser();
  const id = z.guid().safeParse(form.get("book")),
    file = form.get("file");
  if (!id.success || !(file instanceof File) || !file.size || file.size > 700000)
    return { error: "Choose a Goodreads review.json file under 700 KB." };
  const { data: book } = await supabase
    .from("user_books")
    .select("*")
    .eq("id", id.data)
    .eq("user_id", claims.sub)
    .maybeSingle();
  if (!book) return { error: "Choose one of your books." };
  try {
    const { previewGoodreadsReview } = await import("@/lib/goodreads-activity");
    const review = previewGoodreadsReview(JSON.parse(await file.text()), book);
    return review
      ? { review }
      : { error: "The export has no unique written review match for this book." };
  } catch {
    return { error: "Could not read this review export." };
  }
}
