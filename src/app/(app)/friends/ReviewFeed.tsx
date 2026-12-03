import Link from "next/link";
import { BookCover } from "@/components/BookCover";
import type { UserBook } from "@/lib/types";
import { requireUser } from "@/utils/supabase/server";
import { ReviewContent } from "../books/[id]/ReviewAndJournal";

export async function loadFeedReviews(
  books: UserBook[],
  profiles: { id: string; display_name: string | null }[],
  limit: number,
) {
  const { supabase } = await requireUser();
  const { data, error, count } = await supabase
    .from("book_reviews")
    .select("*", { count: "exact" })
    .not("published_at", "is", null)
    .order("published_at", { ascending: false })
    .order("book_id")
    .limit(limit);
  return {
    error: Boolean(error),
    total: count ?? data?.length ?? 0,
    posts: (data ?? []).flatMap((review) => {
      const book = books.find((b) => b.id === review.book_id && b.user_id === review.user_id);
      return book && review.published_at
        ? [
            {
              review,
              book,
              label: profiles.find((p) => p.id === review.user_id)?.display_name ?? "Reader",
              date: review.published_at.slice(0, 10),
              time: review.published_at.slice(11, 16),
            },
          ]
        : [];
    }),
  };
}

export type ReviewPost = Awaited<ReturnType<typeof loadFeedReviews>>["posts"][number];
export function ReviewPostCard({ post }: { post: ReviewPost }) {
  const { review, book, label } = post;
  return (
    <article className="feed-event feed-post series-card">
      <div className="toolbar">
        <BookCover title={book.title} author={book.author} coverUrl={book.cover_url} bookId={book.id} size="small" />
        <div>
          <p>
            {label} reviewed <strong>{book.title}</strong>
          </p>
          <time dateTime={review.published_at ?? undefined}>
            {post.date} · {post.time} UTC
          </time>
          <p>
            <Link href={`/books/${book.id}?tab=review`}>Read full review</Link>
          </p>
        </div>
      </div>
      <ReviewContent review={review} excerpt />
    </article>
  );
}
