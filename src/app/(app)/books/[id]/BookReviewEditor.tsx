"use client";

import { useActionState, useState } from "react";
import type { Tables } from "@/types/database";
import { previewReviewExport, saveBookReview } from "./review-actions";

export function BookReviewEditor({
  bookId,
  bookRating,
  review,
}: {
  bookId: string;
  bookRating: number | null;
  review: Tables<"book_reviews"> | null;
}) {
  const [preview, action, pending] = useActionState(previewReviewExport, {});
  const [imported, setImported] = useState<typeof preview.review>();
  return (
    <>
      <form action={saveBookReview} key={imported ? "imported" : "original"} className="formfield">
        <input type="hidden" name="book" value={bookId} />
        <label>
          Review text{" "}
          <textarea
            className="input"
            name="body"
            defaultValue={imported?.body ?? review?.body}
            maxLength={8000}
            rows={7}
            required
          />
        </label>
        <label>
          Optional star rating{" "}
          <input
            className="input"
            name="rating"
            defaultValue={imported?.rating ?? review?.rating ?? bookRating ?? ""}
            type="number"
            min={0.25}
            max={5}
            step={0.25}
          />
        </label>
        <label className="inline">
          <input
            type="checkbox"
            name="spoiler"
            defaultChecked={imported?.spoiler ?? review?.spoiler}
          />{" "}
          Contains spoilers
        </label>
        <label>
          Visibility{" "}
          <select
            className="select"
            name="visibility"
            defaultValue={!imported && review?.published_at ? "friends" : "private"}
          >
            <option value="private">Private</option>
            <option value="friends">Accepted friends</option>
          </select>
        </label>
        <div className="toolbar">
          <button className="btn primary">Save review</button>
          {review && (
            <button className="btn" name="command" value="delete" formNoValidate>
              Delete review
            </button>
          )}
        </div>
        {review?.published_at && <p className="tiny">Choose Private and save to unpublish.</p>}
      </form>
      <details>
        <summary>Preview a Goodreads review</summary>
        <p className="tiny">
          Choose review.json for this book. Only written review text and its rating and spoiler flag
          are used. Private notes are excluded.
        </p>
        <form action={action} className="toolbar">
          <input type="hidden" name="book" value={bookId} />
          <label>
            Goodreads review export{" "}
            <input
              className="input"
              type="file"
              name="file"
              accept=".json,application/json"
              required
            />
          </label>
          <button className="btn" disabled={pending}>
            Preview review
          </button>
        </form>
        {preview.error && <p role="alert">{preview.error}</p>}
        {preview.review && (
          <>
            <p className="reader-prose">{preview.review.body}</p>
            <button
              type="button"
              className="btn"
              onClick={() => {
                if (
                  review &&
                  !window.confirm(
                    "Load this review into the editor as a private draft? It will replace the editor text.",
                  )
                )
                  return;
                setImported(preview.review);
              }}
            >
              Use as private draft
            </button>
          </>
        )}
      </details>
    </>
  );
}
