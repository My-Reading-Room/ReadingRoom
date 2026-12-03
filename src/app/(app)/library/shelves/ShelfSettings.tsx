"use client";

import { useActionState } from "react";
import type { Tables } from "@/types/database";
import { editPersonalShelf } from "./actions";

export function ShelfSettings({ shelf }: { shelf: Tables<"personal_shelves"> }) {
  const [state, act, busy] = useActionState(editPersonalShelf, {});
  return (
    <details className="settings-row">
      <summary>Manage shelf</summary>
      <form action={act} className="formgrid">
        <input type="hidden" name="id" value={shelf.id} />
        <label className="formfield">
          Shelf name
          <input className="input" name="name" required defaultValue={shelf.name} maxLength={120} />
        </label>
        <label className="formfield">
          Display order
          <input
            className="input"
            name="sort_order"
            type="number"
            min={0}
            max={99999}
            defaultValue={shelf.sort_order}
          />
        </label>
        <label className="inline">
          <input type="checkbox" name="hidden" defaultChecked={shelf.hidden} /> Hide from shelf list
        </label>
        <button type="submit" className="btn" disabled={busy}>
          Save shelf
        </button>
        {(state.error || state.message) && <p role="status">{state.error ?? state.message}</p>}
      </form>
    </details>
  );
}
