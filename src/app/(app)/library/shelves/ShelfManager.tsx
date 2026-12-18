"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import type { ReaderShelf } from "@/data/reader-shelves";
import { useActionForm } from "@/hooks/useActionForm";
import { SHELF_DESCRIPTION_MAX, SHELF_NAME_MAX } from "@/lib/reader-shelves";

import { createShelf, deleteShelf, updateShelf, type ShelfActionState } from "./actions";

function Notice({ state }: { state: ShelfActionState }) {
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

function ShelfFields({ shelf }: { shelf?: ReaderShelf }) {
  return (
    <>
      <input
        className="input"
        name="name"
        required
        maxLength={SHELF_NAME_MAX}
        defaultValue={shelf?.name}
        placeholder="Shelf name, e.g. Christmas list"
        aria-label="Shelf name"
      />
      <input
        className="input"
        name="description"
        maxLength={SHELF_DESCRIPTION_MAX}
        defaultValue={shelf?.description ?? ""}
        placeholder="Description (optional)"
        aria-label="Shelf description"
      />
    </>
  );
}

function ShelfRow({ shelf }: { shelf: ReaderShelf }) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleting, startDeleting] = useTransition();
  const [deleted, setDeleted] = useState<ShelfActionState>({});
  const save = useActionForm<ShelfActionState>(updateShelf, {});
  return (
    <li className="card shelf-row">
      {editing ? (
        <form
          className="toolbar shelf-form"
          onSubmit={(e) => {
            save.onSubmit(e);
            setEditing(false);
          }}
        >
          <input type="hidden" name="shelfId" value={shelf.id} />
          <ShelfFields shelf={shelf} />
          <button className="btn sm primary" type="submit" disabled={save.pending}>
            Save
          </button>
          <button type="button" className="btn sm" onClick={() => setEditing(false)}>
            Cancel
          </button>
        </form>
      ) : (
        <div className="toolbar space">
          <div>
            <Link href={`/library?list=${shelf.id}`}>
              <strong>{shelf.name}</strong>
            </Link>{" "}
            <span className="tiny">
              {shelf.bookCount} book{shelf.bookCount === 1 ? "" : "s"}
            </span>
            {shelf.description && <p className="tiny">{shelf.description}</p>}
          </div>
          <div className="toolbar">
            {confirming ? (
              <>
                <span className="tiny">Delete this shelf? Its books stay in your library.</span>
                <button
                  type="button"
                  className="btn sm danger"
                  disabled={deleting}
                  onClick={() =>
                    startDeleting(async () => {
                      setDeleted(await deleteShelf(shelf.id));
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
              <>
                <button type="button" className="btn sm" onClick={() => setEditing(true)}>
                  Rename
                </button>
                <button type="button" className="btn sm" onClick={() => setConfirming(true)}>
                  Delete
                </button>
              </>
            )}
          </div>
        </div>
      )}
      <Notice state={deleted.error ? deleted : save.state} />
    </li>
  );
}

/** Create, rename and delete the reader's shelves. */
export function ShelfManager({ shelves }: { shelves: ReaderShelf[] }) {
  const create = useActionForm<ShelfActionState>(createShelf, {});
  return (
    <>
      <section className="card">
        <h2 className="section-title">New shelf</h2>
        <form
          className="toolbar shelf-form"
          key={create.state.message ?? "new"}
          onSubmit={create.onSubmit}
        >
          <ShelfFields />
          <button className="btn primary" type="submit" disabled={create.pending}>
            {create.pending ? "Creating…" : "Create shelf"}
          </button>
        </form>
        <Notice state={create.state} />
      </section>
      {shelves.length === 0 ? (
        <p className="notice">No shelves yet. Create one above.</p>
      ) : (
        <ul className="shelf-list">
          {shelves.map((shelf) => (
            <ShelfRow key={shelf.id} shelf={shelf} />
          ))}
        </ul>
      )}
    </>
  );
}
