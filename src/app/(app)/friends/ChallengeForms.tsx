"use client";

import { useState, useTransition } from "react";

import { useActionForm } from "@/hooks/useActionForm";
import { TARGET_MAX, type ChallengeKind } from "@/lib/challenges";

import { createChallenge, endChallenge, type ChallengeActionState } from "./challenge-actions";

function Notice({ state }: { state: ChallengeActionState }) {
  if (state.error)
    return (
      <p className="notice error" role="alert">
        {state.error}
      </p>
    );
  return state.message ? (
    <p className="notice" role="status">
      {state.message}
    </p>
  ) : null;
}

/** Challenge a friend: a yearly target or a race through the same book. */
export function ChallengeForm({
  friends,
  books,
  thisYear,
}: {
  friends: { id: string; name: string }[];
  books: { id: string; title: string; author: string | null; status: string | null }[];
  thisYear: number;
}) {
  const create = useActionForm<ChallengeActionState>(createChallenge, {});
  const [kind, setKind] = useState<ChallengeKind>("books_per_year");
  if (!friends.length)
    return <p className="tiny">Add a friend with a friend code in Settings to challenge them.</p>;
  const groups = [
    ["reading", "Currently reading"],
    ["tbr", "Want to read"],
    ["other", "Everything else"],
  ] as const;
  return (
    <form className="challenge-form" onSubmit={create.onSubmit}>
      <div className="formfield">
        <label htmlFor="challenge-friend">Challenge</label>
        <select id="challenge-friend" className="select" name="opponent" required>
          {friends.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      </div>
      <div className="segmented" role="radiogroup" aria-label="Kind of challenge">
        {(
          [
            ["books_per_year", "Books this year"],
            ["same_book", "Same book"],
          ] as const
        ).map(([value, label]) => (
          <label key={value} className={`seg-btn ${kind === value ? "active" : ""}`}>
            <input
              type="radio"
              name="kind"
              value={value}
              checked={kind === value}
              onChange={() => setKind(value)}
              hidden
            />
            {label}
          </label>
        ))}
      </div>
      {kind === "books_per_year" ? (
        <>
          <div className="toolbar">
            <div className="formfield">
              <label htmlFor="challenge-target">First to</label>
              <input
                id="challenge-target"
                className="input"
                name="target"
                type="number"
                min={1}
                max={TARGET_MAX}
                defaultValue={12}
                required
              />
            </div>
            <div className="formfield">
              <label htmlFor="challenge-year">books in</label>
              <select id="challenge-year" className="select" name="year" defaultValue={thisYear}>
                <option value={thisYear}>{thisYear}</option>
                <option value={thisYear + 1}>{thisYear + 1}</option>
              </select>
            </div>
          </div>
          <p className="tiny">Only books you each finish from today count.</p>
        </>
      ) : books.length ? (
        <div className="formfield">
          <label htmlFor="challenge-book">Race to finish</label>
          <select id="challenge-book" className="select" name="book" required>
            {groups.map(([status, label]) => {
              const options = books.filter((b) =>
                status === "other"
                  ? b.status !== "reading" && b.status !== "tbr"
                  : b.status === status,
              );
              return options.length ? (
                <optgroup key={status} label={label}>
                  {options.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.title}
                      {b.author ? ` — ${b.author}` : ""}
                    </option>
                  ))}
                </optgroup>
              ) : null;
            })}
          </select>
          <p className="tiny">
            Pick from your library; add the book first if you don&apos;t have it. Your friend reads
            their own copy (any edition) and adds it if they need to.
          </p>
        </div>
      ) : (
        <p className="tiny">Add the book to your library first, then challenge a friend to it.</p>
      )}
      <div className="toolbar">
        <button className="btn primary" type="submit" disabled={create.pending}>
          {create.pending ? "Starting…" : "Start challenge"}
        </button>
        <span className="tiny">It starts right away for both of you.</span>
      </div>
      <Notice state={create.state} />
    </form>
  );
}

/** End an open challenge, or archive a decided one (it stays under Finished). */
export function EndChallengeButton({ id, archive = false }: { id: string; archive?: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ChallengeActionState>({});
  return (
    <span className="inline">
      {confirming ? (
        <>
          <span className="tiny">
            {archive ? "Archive this challenge?" : "End this challenge for both of you?"}
          </span>
          <button
            type="button"
            className="btn sm danger"
            disabled={pending}
            onClick={() =>
              start(async () => {
                setResult(await endChallenge(id));
                setConfirming(false);
              })
            }
          >
            {archive ? "Archive" : "End it"}
          </button>
          <button type="button" className="btn sm" onClick={() => setConfirming(false)}>
            Cancel
          </button>
        </>
      ) : (
        <button type="button" className="btn sm" onClick={() => setConfirming(true)}>
          {archive ? "Archive" : "End challenge"}
        </button>
      )}
      <Notice state={result} />
    </span>
  );
}
