"use client";

import Link from "next/link";
import { useState } from "react";

import { isSeriesSourceURL } from "@/lib/series-catalog";
import type { ChangeFields, ChangeItem, ShelfEntry } from "@/lib/library-changes";
import { applyReviewedChanges } from "./actions";

const PAGE_SIZE = 12;
const labels: Record<string, string> = {
  started_on: "Started reading",
  finished_on: "Finished reading",
  tbr_added_on: "TBR entry date",
  goodreads_added_on: "Goodreads Date Added (approximate)",
  goodreads_book_id: "Goodreads Book ID",
  series_checked_at: "Catalog checked at",
  series_total: "Currently cataloged installments",
};
const label = (key: string) => labels[key] ?? key.replaceAll("_", " ");
const value = (x: unknown) =>
  x == null ? "—" : typeof x === "object" ? JSON.stringify(x) : String(x);

export function ChangeReview({
  items,
  allowUndo = false,
}: {
  items: ChangeItem[];
  allowUndo?: boolean;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [updates, setUpdates] = useState<Record<string, { state: string; message: string | null }>>(
    {},
  );
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  const [error, setError] = useState("");
  const rows = items.map((item) => {
    const result = updates[item.id];
    return result
      ? {
          ...item,
          state: ["retry", "edition-conflict", "created-book", "unavailable"].includes(result.state)
            ? item.state
            : result.state,
          message: result.message,
        }
      : item;
  });
  const eligible = rows.filter((item) =>
    allowUndo ? item.state === "applied" && !item.create_book : item.state === "pending",
  );
  const selection = eligible.filter((item) => selected.includes(item.id));
  async function run() {
    setBusy(true);
    setDone(0);
    setError("");
    try {
      for (let i = 0; i < selection.length; i += 25) {
        const response = await applyReviewedChanges(
          selection.slice(i, i + 25).map((row) => row.id),
          allowUndo,
        );
        if (response.error) {
          setError(response.error);
          break;
        }
        const outcomes = response.outcomes ?? [];
        setUpdates((current) => ({
          ...current,
          ...Object.fromEntries(outcomes.map((row) => [row.id, row])),
        }));
        setDone(i + outcomes.length);
      }
    } catch {
      setError(
        "The review was interrupted. Open Library update history to resume or download results.",
      );
    } finally {
      setBusy(false);
    }
  }
  function download() {
    const report = rows.map(
      ({
        book_label,
        book_id,
        source,
        state,
        message,
        before_fields,
        after_fields,
        shelf_entries,
        applied_at,
      }) => ({
        book: book_label,
        book_id,
        source,
        state,
        message,
        before: before_fields,
        after: after_fields,
        shelves: shelf_entries,
        applied_at,
      }),
    );
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "reading-room-change-report.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (!rows.length) return null;
  return (
    <div className="settings-row">
      <div className="toolbar">
        <button
          type="button"
          className="btn sm"
          onClick={() => setSelected(eligible.map((row) => row.id))}
          disabled={busy || !eligible.length}
        >
          Select all eligible
        </button>
        <button
          type="button"
          className="btn sm"
          onClick={() => setSelected([])}
          disabled={busy || !selected.length}
        >
          Clear selection
        </button>
        <button type="button" className="btn sm" onClick={download}>
          Download change report
        </button>
      </div>
      {allowUndo && (
        <p className="tiny">
          Undo checks the affected fields and keeps newer edits. New books can be reviewed
          individually in My Library.
        </p>
      )}
      {rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map((item) => {
        const fields = item.after_fields as ChangeFields;
        const before = item.before_fields as ChangeFields;
        const shelves = item.shelf_entries as ShelfEntry[];
        return (
          <details key={item.id} className="series-card">
            <summary>
              <strong>{item.book_label}</strong> · {item.create_book ? "New book" : "Update"} ·{" "}
              {item.state}
            </summary>
            <div className="form-footer">
              <label className="inline">
                <input
                  type="checkbox"
                  checked={selected.includes(item.id)}
                  disabled={busy || !eligible.some((e) => e.id === item.id)}
                  onChange={(e) =>
                    setSelected((current) =>
                      e.target.checked
                        ? [...current, item.id]
                        : current.filter((id) => id !== item.id),
                    )
                  }
                />
                Include {item.book_label}
              </label>
              <p className="tiny">{item.source}</p>
              {item.message && <p className="notice warn">{item.message}</p>}
              <ul>
                {Object.entries(fields).map(([key, next]) => (
                  <li key={key}>
                    <strong>{label(key)}</strong> {value(before[key])} → {value(next)}
                    {item.kind === "dates" && (
                      <small>
                        {" "}
                        ·{" "}
                        {key === "tbr_added_on"
                          ? "Want to Read action date (UTC)"
                          : "Goodreads reading-pass calendar date"}
                      </small>
                    )}
                    {key === "series_source_url" &&
                      typeof next === "string" &&
                      isSeriesSourceURL(next) && (
                        <>
                          {" "}
                          ·{" "}
                          <a href={next} target="_blank" rel="noreferrer">
                            List Of Books source
                          </a>
                        </>
                      )}
                  </li>
                ))}
                {shelves.map((shelf) => (
                  <li key={shelf.key}>
                    Personal shelf · {shelf.name}
                    {shelf.position ? ` · Goodreads position ${shelf.position}` : ""}
                  </li>
                ))}
              </ul>
              {item.book_id && !item.create_book && (
                <Link href={`/books/${item.book_id}`}>Book Details</Link>
              )}
            </div>
          </details>
        );
      })}
      {rows.length > PAGE_SIZE && (
        <div className="toolbar">
          <button
            type="button"
            className="btn sm"
            disabled={!page}
            onClick={() => setPage(page - 1)}
          >
            Previous
          </button>
          <span className="tiny">
            {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, rows.length)} of {rows.length}
          </span>
          <button
            type="button"
            className="btn sm"
            disabled={(page + 1) * PAGE_SIZE >= rows.length}
            onClick={() => setPage(page + 1)}
          >
            Next
          </button>
        </div>
      )}
      <div className="toolbar form-footer">
        <button
          type="button"
          className="btn primary"
          disabled={busy || !selection.length}
          onClick={run}
        >
          {busy
            ? "Saving…"
            : allowUndo
              ? `Undo selected (${selection.length})`
              : `Apply selected (${selection.length})`}
        </button>
        <span className="tiny" role="status">
          {done > 0 && `${done} items checked. See each item for its result.`}
        </span>
      </div>
      {error && (
        <p className="notice warn" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
