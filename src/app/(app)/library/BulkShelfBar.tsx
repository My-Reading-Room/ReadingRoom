"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import type { ReaderShelf } from "@/data/reader-shelves";

import { shelveBooks, type ShelfActionState } from "./shelves/actions";

type Action = "add" | "remove" | "move";

/** Add, remove or move the selected books, for one of your shelves. */
export function BulkShelfBar({
  selected,
  shelves,
  currentShelf,
  onDone,
}: {
  selected: string[];
  shelves: ReaderShelf[];
  /** The shelf the library is filtered to, if any: the source for remove and move. */
  currentShelf: ReaderShelf | null;
  onDone: () => void;
}) {
  const [action, setAction] = useState<Action>("add");
  const [target, setTarget] = useState("");
  const [busy, startBusy] = useTransition();
  const [result, setResult] = useState<ShelfActionState>({});
  const targets = shelves.filter((s) => action !== "move" || s.id !== currentShelf?.id);
  const ready =
    selected.length > 0 &&
    (action === "remove" ? !!currentShelf : !!target && targets.some((s) => s.id === target));

  const apply = () =>
    startBusy(async () => {
      const result = await shelveBooks(
        action === "move"
          ? { action, bookIds: selected, fromShelfId: currentShelf?.id, shelfId: target }
          : { action, bookIds: selected, shelfId: action === "remove" ? currentShelf?.id : target },
      );
      setResult(result);
      if (result.message) onDone();
    });

  return (
    <div className="card toolbar bulk-shelf-bar" role="region" aria-label="Shelve selected books">
      <strong>{selected.length} selected</strong>
      <select
        className="select"
        aria-label="What to do"
        value={action}
        onChange={(e) => {
          setAction(e.target.value as Action);
          setResult({});
        }}
      >
        <option value="add">Add to shelf</option>
        {currentShelf && <option value="remove">Remove from “{currentShelf.name}”</option>}
        {currentShelf && <option value="move">Move from “{currentShelf.name}” to</option>}
      </select>
      {action !== "remove" && (
        <select
          className="select"
          aria-label="Shelf"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
        >
          <option value="">Choose a shelf…</option>
          {targets.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      )}
      <button type="button" className="btn sm primary" disabled={!ready || busy} onClick={apply}>
        {busy ? "Working…" : "Apply"}
      </button>
      {shelves.length === 0 ? (
        <span className="tiny">
          You have no shelves yet. <Link href="/books/add?section=shelves">Create one</Link> first.
        </span>
      ) : (
        !currentShelf && (
          <span className="tiny">To remove or move books, first filter to a shelf.</span>
        )
      )}
      {result.error && (
        <span className="notice error" role="alert">
          {result.error}
        </span>
      )}
      {result.message && (
        <span className="notice" role="status">
          {result.message}
        </span>
      )}
    </div>
  );
}
