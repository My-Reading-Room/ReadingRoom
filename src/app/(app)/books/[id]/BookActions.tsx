"use client";

import { useActionState, useState, useTransition } from "react";

import { useLocalToday } from "@/hooks/useLocalToday";
import { Icon } from "@/components/Icon";

import { startReread, toggleFavorite, type BookActionState } from "./actions";

/** "Add to favorites" / "In your favorites" as a pressed-state toggle. */
export function FavoriteToggle({ bookId, favorite }: { bookId: string; favorite: boolean }) {
  const [result, setResult] = useState<BookActionState>({});
  const [pending, startTransition] = useTransition();
  return (
    <>
      <button
        type="button"
        className="btn-link"
        aria-pressed={favorite}
        disabled={pending}
        onClick={() => startTransition(async () => setResult(await toggleFavorite(bookId)))}
      >
        <Icon name="heart" className={favorite ? "tinted" : "off"} />{" "}
        {favorite ? "In your favorites" : "Add to favorites"}
      </button>
      {(result.error || result.message) && (
        <span className="sr-only" role="status">
          {result.error ?? result.message}
        </span>
      )}
    </>
  );
}

/**
 * "Read it again" / "Pick it back up": starts a new reading pass after asking
 * in the page. Earlier passes, dates and sessions stay saved.
 */
export function RereadButton({
  bookId,
  title,
  label,
}: {
  bookId: string;
  title: string;
  label: string;
}) {
  const today = useLocalToday();
  const [asking, setAsking] = useState(false);
  const [state, action, pending] = useActionState<BookActionState, FormData>(
    startReread.bind(null, bookId),
    {},
  );
  return (
    <>
      <button type="button" className="btn-paint" onClick={() => setAsking(true)}>
        {label}
      </button>
      {asking && (
        <form action={action} className="confirm-inline" onSubmit={() => setAsking(false)}>
          <input type="hidden" name="today" value={today} />
          <p>
            Start a new reading of <em>{title}</em>? Earlier dates and sessions stay saved, and the
            current page goes back to 0.
          </p>
          <div className="confirm-inline-actions">
            <button className="btn-paint" type="submit" disabled={pending}>
              Start reading again
            </button>
            <button className="btn-link" type="button" onClick={() => setAsking(false)}>
              Not now
            </button>
          </div>
        </form>
      )}
      {(state.error || state.message) && (
        <p className={state.error ? "notice error" : "notice"} role="status">
          {state.error ?? state.message}
        </p>
      )}
    </>
  );
}
