"use client";

import Link from "next/link";
import { useState } from "react";
import { BookCover } from "@/components/BookCover";
import { useCatalogSearch } from "@/hooks/useCatalogSearch";
import { sameCatalogWork } from "@/lib/edition-switch";
import type { CatalogBook } from "@/lib/catalog";
import type { ChangeItem } from "@/lib/library-changes";
import { ChangeReview } from "../../library/changes/ChangeReview";
import { previewEditionSwitch } from "./edition-actions";

type Book = {
  id: string;
  title: string;
  author: string;
  work_key: string | null;
  current_page: number;
  isbn: string | null;
};
export function EditionSwitch({ book }: { book: Book }) {
  const lookup = useCatalogSearch();
  const [query, setQuery] = useState(`${book.title} ${book.author}`);
  const [works, setWorks] = useState<CatalogBook[]>([]);
  const [editions, setEditions] = useState<CatalogBook[]>([]);
  const [chosen, setChosen] = useState<CatalogBook | null>(null);
  const [replaceCover, setReplaceCover] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [items, setItems] = useState<ChangeItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const label = (e: CatalogBook) =>
    [e.binding, e.edition_year, e.publisher, e.page_count ? `${e.page_count} pages` : null, e.isbn]
      .filter(Boolean)
      .join(" · ");
  return (
    <details className="card settings-row">
      <summary className="small-title">Change edition</summary>
      <p className="tiny">
        Search by ISBN, title, author, format or year. Only a verifiable edition of this work can be
        applied.
      </p>
      <form
        className="toolbar"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!query.trim()) return;
          setItems([]);
          setChosen(null);
          setMessage("");
          setEditions([]);
          setWorks([]);
          const results = await lookup.search(query.trim());
          if (!results) return;
          const directs = results.filter((r) => r.kind === "edition");
          setEditions(directs);
          setWorks(results.filter((r) => r.kind === "work" && sameCatalogWork(book, r)));
          if (
            !directs.length &&
            !results.some((r) => r.kind === "work" && sameCatalogWork(book, r))
          )
            setMessage("No matching works or ISBN editions found.");
        }}
      >
        <label className="formfield">
          Search editions
          <input
            className="input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            maxLength={200}
            required
          />
        </label>
        <button type="submit" className="btn" disabled={lookup.busy || busy}>
          Search catalog
        </button>
      </form>
      {book.work_key && (
        <button
          type="button"
          className="btn sm"
          disabled={lookup.busy || busy}
          onClick={async () => {
            setItems([]);
            setChosen(null);
            setMessage("");
            setEditions(
              (await lookup.loadEditions({
                kind: "work",
                key: book.work_key!,
                title: book.title,
                author: book.author,
              } as CatalogBook)) ?? [],
            );
          }}
        >
          Find editions of this book
        </button>
      )}
      <ul>
        {works.map((w) => (
          <li key={w.key}>
            <button
              type="button"
              className="btn sm"
              disabled={lookup.busy || busy}
              onClick={async () => {
                setItems([]);
                setChosen(null);
                setMessage("");
                setEditions((await lookup.loadEditions(w)) ?? []);
              }}
            >
              Show editions of {w.title}
            </button>
          </li>
        ))}
      </ul>
      {editions.length > 0 && (
        <label className="formfield">
          Choose a catalog edition
          <select
            className="select"
            value={chosen?.key ?? ""}
            onChange={(e) => {
              setChosen(editions.find((edition) => edition.key === e.target.value) ?? null);
              setItems([]);
              setConfirm(false);
              setMessage("");
            }}
          >
            <option value="">Select an edition</option>
            {editions.map((edition, index) => (
              <option key={edition.key + "-" + index} value={edition.key}>
                {edition.title} · {label(edition) || "Edition details unavailable"}
              </option>
            ))}
          </select>
        </label>
      )}
      {chosen && (
        <div className="settings-row">
          <div className="inline">
            <BookCover
              title={chosen.title}
              author={chosen.author}
              coverUrl={chosen.cover_url}
              size="small"
            />
            <span>{label(chosen)}</span>
          </div>
          <label className="inline">
            <input
              type="checkbox"
              checked={replaceCover}
              onChange={(e) => {
                setReplaceCover(e.target.checked);
                setItems([]);
              }}
            />{" "}
            Replace cover if the edition has a usable image
          </label>
          {book.current_page > 0 && (
            <label className="inline">
              <input
                type="checkbox"
                checked={confirm}
                onChange={(e) => {
                  setConfirm(e.target.checked);
                  setItems([]);
                }}
              />{" "}
              Keep my current page and recorded page positions as entered
            </label>
          )}
          <button
            type="button"
            className="btn primary"
            disabled={busy || (!confirm && book.current_page > 0)}
            onClick={async () => {
              setBusy(true);
              setItems([]);
              setMessage("");
              try {
                const result = await previewEditionSwitch(book.id, {
                  key: chosen.edition_key ?? chosen.key,
                  work: chosen.work_key || undefined,
                  isbn: chosen.isbn || undefined,
                  replaceCover,
                });
                if (result.error) {
                  setMessage(result.error);
                  return;
                }
                setItems(result.items ?? []);
                setMessage(
                  `${result.historyCount ?? 0} sessions retain their original edition and page data. Confirm the field changes below.`,
                );
              } catch {
                setMessage("Could not build a verified edition preview.");
              } finally {
                setBusy(false);
              }
            }}
          >
            Preview edition switch
          </button>
        </div>
      )}
      {(message || lookup.error) && (
        <p className="notice" role="status">
          {message || lookup.error}
        </p>
      )}
      <ChangeReview key={items[0]?.id ?? "edition"} items={items} />
      <p className="tiny">
        <Link href="/library/changes">
          Review previous edition changes or undo compatible changes.
        </Link>
      </p>
    </details>
  );
}
