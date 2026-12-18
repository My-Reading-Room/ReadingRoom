import Link from "next/link";

import { BookCover } from "@/components/BookCover";
import { ReviewBody } from "@/components/ReviewBody";
import type { FeedReview } from "@/data/reviews";
import { formatDate } from "@/lib/book-display";

/** Reviews you and your friends chose to share, newest first. */
export function ReviewFeed({ reviews }: { reviews: FeedReview[] }) {
  return (
    <>
      <div className="eyebrow">Your reading community</div>
      <h1 className="heading">Reviews</h1>
      <p className="subtitle">Reviews shared with friends. Private reviews never appear here.</p>
      {reviews.length === 0 ? (
        <div className="card feed-empty">
          <strong>No shared reviews yet</strong>
          <p>
            Write one from a book&apos;s Review tab, or when you finish a book, and choose &ldquo;My
            friends&rdquo;.
          </p>
        </div>
      ) : (
        reviews.map((r) => (
          <article className="card review-card" key={r.book_id}>
            <div className="inline session-book">
              <BookCover
                title={r.book.title}
                author={r.book.author}
                coverUrl={r.book.cover_url}
                size="small"
              />
              <div>
                <p className="tiny">
                  {r.reviewer} · {r.shared_at ? formatDate(r.shared_at.slice(0, 10)) : ""}
                </p>
                <Link href={`/books/${r.book.id}?tab=review`}>
                  <strong>{r.book.title}</strong>
                </Link>
                <p className="tiny">{r.book.author}</p>
                <ReviewBody body={r.body} spoiler={r.spoiler} rating={r.book.rating} />
              </div>
            </div>
          </article>
        ))
      )}
    </>
  );
}
