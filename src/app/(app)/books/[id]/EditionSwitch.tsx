"use client";

import { useState, useTransition } from "react";

import { BookCover } from "@/components/BookCover";
import { useActionForm } from "@/hooks/useActionForm";
import { suggestedPage } from "@/lib/edition-switch";

import {
  listEditions,
  switchToEdition,
  type EditionChoice,
  type SwitchState,
} from "./edition-actions";

const describe = (e: EditionChoice) =>
  [
    e.publisher,
    e.year,
    e.binding,
    e.pages ? `${e.pages} pages` : null,
    e.isbn ? `ISBN ${e.isbn}` : null,
  ]
    .filter(Boolean)
    .join(" · ") || "Details not listed";

/** Change which edition of this book you're reading. */
export function EditionSwitch({
  book,
}: {
  book: {
    id: string;
    title: string;
    author: string;
    status: string;
    current_page: number;
    page_count: number | null;
    publisher: string | null;
    edition_year: number | null;
  };
}) {
  const [editions, setEditions] = useState<EditionChoice[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [loading, startLoading] = useTransition();
  const [chosen, setChosen] = useState<EditionChoice | null>(null);
  const save = useActionForm<SwitchState>(switchToEdition, {});
  // After a switch, go back to the start; the page reloads the new edition.
  const [handled, setHandled] = useState(save.state);
  if (save.state !== handled) {
    setHandled(save.state);
    if (save.state.message) {
      setChosen(null);
      setEditions(null);
    }
  }
  const suggested = chosen ? suggestedPage(book.current_page, book.page_count, chosen.pages) : null;
  const finished = book.status === "finished";

  return (
    <section className="card edition-switch">
      <h3 className="small-title">Edition</h3>
      <p className="tiny">
        Now:{" "}
        {[book.publisher, book.edition_year, book.page_count ? `${book.page_count} pages` : null]
          .filter(Boolean)
          .join(" · ") || "edition details not recorded"}
        . Sessions you&apos;ve logged keep the edition they were read in.
      </p>
      {save.state.message && (
        <p className="notice" role="status">
          {save.state.message}
        </p>
      )}
      {!editions ? (
        <button
          type="button"
          className="btn sm"
          disabled={loading}
          onClick={() =>
            startLoading(async () => {
              const result = await listEditions(book.id);
              setLoadError(result.error ?? "");
              setEditions(result.editions ?? null);
            })
          }
        >
          {loading ? "Looking up editions…" : "Change edition"}
        </button>
      ) : chosen ? (
        <form onSubmit={save.onSubmit} className="edition-confirm">
          <input type="hidden" name="bookId" value={book.id} />
          <input type="hidden" name="editionKey" value={chosen.key} />
          <p>
            Switch to <strong>{describe(chosen)}</strong>?
          </p>
          {finished ? (
            <p className="tiny">This book is finished, so it stays at the last page.</p>
          ) : (
            <label>
              Your page in this edition{" "}
              <input
                className="input"
                type="number"
                name="currentPage"
                min={0}
                max={chosen.pages ?? undefined}
                defaultValue={suggested ?? book.current_page}
                required
              />
              <span className="tiny">
                {suggested != null
                  ? ` Page ${book.current_page} of ${book.page_count} is about page ${suggested} here.`
                  : " Check this: the page count of one edition isn't known."}
              </span>
            </label>
          )}
          {save.state.error && (
            <p className="notice error" role="alert">
              {save.state.error}
            </p>
          )}
          <div className="toolbar">
            <button className="btn sm primary" type="submit" disabled={save.pending}>
              {save.pending ? "Switching…" : "Switch edition"}
            </button>
            <button type="button" className="btn sm" onClick={() => setChosen(null)}>
              Back to the list
            </button>
          </div>
        </form>
      ) : editions.length === 0 ? (
        <p className="tiny">Open Library lists no other editions of this book.</p>
      ) : (
        <ul className="edition-list">
          {editions.map((e) => (
            <li key={e.key} className="inline session-book">
              <BookCover title={e.title} author={book.author} coverUrl={e.cover} size="small" />
              <span className="tiny">{describe(e)}</span>
              <button type="button" className="btn sm" onClick={() => setChosen(e)}>
                Use this edition
              </button>
            </li>
          ))}
        </ul>
      )}
      {loadError && (
        <p className="notice error" role="alert">
          {loadError}
        </p>
      )}
    </section>
  );
}
