import { formatRating } from "@/lib/book-display";

/** A review's text, hidden behind a click when it contains spoilers. */
export function ReviewBody({
  body,
  spoiler,
  rating,
}: {
  body: string;
  spoiler: boolean;
  rating: number | null;
}) {
  const text = <p className="review-body">{body}</p>;
  return (
    <div className="review">
      {rating != null && <p className="review-rating">{formatRating(rating)}</p>}
      {spoiler ? (
        <details>
          <summary>Contains spoilers · show review</summary>
          {text}
        </details>
      ) : (
        text
      )}
    </div>
  );
}
