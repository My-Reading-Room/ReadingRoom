"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import type { ReaderShelf } from "@/data/reader-shelves";

import { setBookShelves, type ShelfActionState } from "../../library/shelves/actions";

/** Which of your shelves this book is on. */
export function BookShelves({
  bookId,
  shelves,
  onShelves,
}: {
  bookId: string;
  shelves: ReaderShelf[];
  onShelves: string[];
}) {
  const [chosen, setChosen] = useState(() => new Set(onShelves));
  const [saving, startSaving] = useTransition();
  const [result, setResult] = useState<ShelfActionState>({});
  const changed = chosen.size !== onShelves.length || onShelves.some((id) => !chosen.has(id));
  return (
    <section className="card book-shelves">
      <h3 className="small-title">My shelves</h3>
      {shelves.length === 0 ? (
        <p className="tiny">
          You don&apos;t have any shelves yet.{" "}
          <Link href="/books/add?section=shelves">Create one</Link>.
        </p>
      ) : (
        <>
          <div className="toolbar">
            {shelves.map((shelf) => (
              <label key={shelf.id} className="inline">
                <input
                  type="checkbox"
                  checked={chosen.has(shelf.id)}
                  onChange={(e) => {
                    const next = new Set(chosen);
                    if (e.target.checked) next.add(shelf.id);
                    else next.delete(shelf.id);
                    setChosen(next);
                    setResult({});
                  }}
                />{" "}
                {shelf.name}
              </label>
            ))}
          </div>
          <div className="toolbar">
            <button
              type="button"
              className="btn sm primary"
              disabled={!changed || saving}
              onClick={() =>
                startSaving(async () => setResult(await setBookShelves(bookId, [...chosen])))
              }
            >
              {saving ? "Saving…" : "Save shelves"}
            </button>
            <Link className="tiny" href="/books/add?section=shelves">
              Manage shelves
            </Link>
          </div>
        </>
      )}
      {result.error && (
        <p className="notice error" role="alert">
          {result.error}
        </p>
      )}
      {result.message && (
        <p className="notice" role="status">
          {result.message}
        </p>
      )}
    </section>
  );
}
