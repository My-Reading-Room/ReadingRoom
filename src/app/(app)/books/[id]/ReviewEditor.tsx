"use client";

import { useState, useTransition } from "react";

import { ReviewBody } from "@/components/ReviewBody";
import type { BookReview } from "@/data/reviews";
import { useActionForm } from "@/hooks/useActionForm";
import { formatRating } from "@/lib/book-display";
import { REVIEW_MAX, REVIEW_VISIBILITY_LABELS } from "@/lib/book-review";

import { deleteReview, saveReview, type ReviewActionState } from "./review-actions";

/** Write, change or delete your review of a book in your library. */
export function ReviewEditor({
  bookId,
  rating,
  review,
}: {
  bookId: string;
  rating: number | null;
  review: BookReview | null;
}) {
  const save = useActionForm<ReviewActionState>(saveReview, {});
  const [removing, startRemoving] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [removed, setRemoved] = useState<ReviewActionState>({});
  const result = removed.message || removed.error ? removed : save.state;

  return (
    <section className="card">
      <h2 className="section-title">{review ? "Your review" : "Write a review"}</h2>
      <p className="section-sub">
        Your rating: <strong>{formatRating(rating) ?? "not rated"}</strong>. It shows with the
        review; change it under Book details.
      </p>
      {review && (
        <>
          <p className="tiny">
            {review.visibility === "friends" ? "Shared with your friends" : "Only you can see this"}
          </p>
          <ReviewBody body={review.body} spoiler={review.spoiler} rating={null} />
        </>
      )}
      <form
        onSubmit={(e) => {
          setRemoved({});
          save.onSubmit(e);
        }}
        className="review-form"
        key={review?.updated_at ?? "new"}
      >
        <input type="hidden" name="bookId" value={bookId} />
        <label htmlFor="review-body">{review ? "Edit your review" : "Your review"}</label>
        <textarea
          id="review-body"
          name="body"
          className="textarea"
          rows={6}
          maxLength={REVIEW_MAX}
          defaultValue={review?.body ?? ""}
          required
        />
        <label htmlFor="review-visibility">Who can see it</label>
        <select
          id="review-visibility"
          name="visibility"
          className="select"
          defaultValue={review?.visibility ?? "private"}
        >
          {Object.entries(REVIEW_VISIBILITY_LABELS).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
        <label className="inline">
          <input type="checkbox" name="spoiler" defaultChecked={review?.spoiler} /> Contains
          spoilers
        </label>
        {result.error && (
          <div className="notice error" role="alert">
            {result.error}
          </div>
        )}
        {result.message && (
          <div className="notice" role="status">
            {result.message}
          </div>
        )}
        <div className="toolbar">
          <button className="btn primary" type="submit" disabled={save.pending}>
            {save.pending ? "Saving…" : "Save review"}
          </button>
          {review &&
            (confirming ? (
              <>
                <span className="tiny">Delete this review?</span>
                <button
                  type="button"
                  className="btn sm danger"
                  disabled={removing}
                  onClick={() =>
                    startRemoving(async () => {
                      setRemoved(await deleteReview(bookId));
                      setConfirming(false);
                    })
                  }
                >
                  Delete it
                </button>
                <button type="button" className="btn sm" onClick={() => setConfirming(false)}>
                  Cancel
                </button>
              </>
            ) : (
              <button type="button" className="btn sm" onClick={() => setConfirming(true)}>
                Delete review
              </button>
            ))}
        </div>
      </form>
    </section>
  );
}
