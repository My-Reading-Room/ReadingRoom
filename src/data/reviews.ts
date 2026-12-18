import "server-only";

import type { ReviewVisibility } from "@/lib/book-review";
import { requireUser } from "@/utils/supabase/server";

export type BookReview = {
  book_id: string;
  user_id: string;
  body: string;
  visibility: ReviewVisibility;
  spoiler: boolean;
  shared_at: string | null;
  updated_at: string;
};

const COLUMNS = "book_id,user_id,body,visibility,spoiler,shared_at,updated_at";

/** The book's review, if the viewer may see it (their own, or a friend's shared one; RLS decides). */
export async function getBookReview(bookId: string): Promise<BookReview | null> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("book_reviews")
    .select(COLUMNS)
    .eq("book_id", bookId)
    .maybeSingle()
    .overrideTypes<BookReview, { merge: false }>();
  if (error) throw new Error("Could not load this book's review.");
  return data;
}

export type FeedReview = BookReview & {
  mine: boolean;
  reviewer: string;
  book: {
    id: string;
    title: string;
    author: string;
    cover_url: string | null;
    rating: number | null;
  };
};

/** Shared reviews from you and your friends, newest share first. */
export async function getReviewFeed(limit: number): Promise<FeedReview[]> {
  const { supabase, claims } = await requireUser();
  const { data: reviews, error } = await supabase
    .from("book_reviews")
    .select(COLUMNS)
    .eq("visibility", "friends")
    .order("shared_at", { ascending: false })
    .order("book_id")
    .limit(limit)
    .overrideTypes<BookReview[], { merge: false }>();
  if (error) throw new Error("Could not load reviews.");
  if (!reviews?.length) return [];
  const [books, profiles] = await Promise.all([
    supabase
      .from("library_books")
      .select("id,title,author,cover_url,rating")
      .in(
        "id",
        reviews.map((r) => r.book_id),
      ),
    supabase
      .from("profiles")
      .select("id,display_name")
      .in("id", [...new Set(reviews.map((r) => r.user_id))]),
  ]);
  if (books.error || profiles.error) throw new Error("Could not load reviews.");
  const bookOf = new Map(books.data.map((b) => [b.id, b]));
  const nameOf = new Map(profiles.data.map((p) => [p.id, p.display_name]));
  // A review whose book the viewer can no longer see (say, an ended friendship) is skipped.
  return reviews.flatMap((r) => {
    const book = bookOf.get(r.book_id);
    if (!book) return [];
    return [
      {
        ...r,
        mine: r.user_id === claims.sub,
        reviewer: r.user_id === claims.sub ? "You" : nameOf.get(r.user_id) || "A friend",
        book,
      },
    ];
  });
}
