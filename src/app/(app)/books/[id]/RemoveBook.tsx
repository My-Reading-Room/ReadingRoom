"use client";

import { useState, useTransition } from "react";

import { deleteBook, type BookActionState } from "./actions";

/** "Remove this book" with the question asked in the page, never a browser confirm(). */
export function RemoveBook({ bookId, title }: { bookId: string; title: string }) {
  const [asking, setAsking] = useState(false);
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<BookActionState>({});

  if (!asking) {
    return (
      <div className="remove-book">
        <button type="button" className="btn-link danger" onClick={() => setAsking(true)}>
          Remove this book
        </button>
        {result.error && (
          <p className="notice error" role="alert">
            {result.error}
          </p>
        )}
      </div>
    );
  }
  return (
    <div className="remove-book is-asking" role="alertdialog" aria-labelledby="remove-question">
      <p id="remove-question">
        Remove <em>{title}</em>, along with its sessions, notes and review? This cannot be undone.
      </p>
      <div className="remove-book-actions">
        <button
          type="button"
          className="btn-paint danger"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              // Success redirects to the library; only an error comes back here.
              setResult(await deleteBook(bookId));
              setAsking(false);
            })
          }
        >
          {pending ? "Removing…" : "Remove it"}
        </button>
        <button type="button" className="btn-link" onClick={() => setAsking(false)}>
          Keep it
        </button>
      </div>
    </div>
  );
}
