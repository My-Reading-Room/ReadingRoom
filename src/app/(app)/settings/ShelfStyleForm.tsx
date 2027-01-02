"use client";

import { useState, useTransition } from "react";

import { saveShelfPrefs, type ShelfResult } from "@/app/(app)/shelf/actions";
import { ShelfOrnament } from "@/components/shelf/ShelfDecor";
import type { ShelfPrefs } from "@/lib/shelf";
import {
  chosenItems,
  decorAmount,
  SHELF_ITEM_KINDS,
  shelfItem,
  type ShelfItemId,
} from "@/lib/shelf-decor";

// Saved values (shelf_settings) and how they read here.
type Choice = "finish" | "display_mode" | "decor_amount";
const CHOICES: { key: Choice; label: string; options: [string, string][] }[] = [
  {
    key: "finish",
    label: "Wood",
    options: [
      ["walnut", "Walnut"],
      ["oak", "Oak"],
      ["slate", "Slate"],
    ],
  },
  {
    key: "display_mode",
    label: "Books on the shelf",
    options: [
      ["mix", "Mixed"],
      ["covers", "All covers"],
      ["spines", "All spines"],
    ],
  },
  {
    key: "decor_amount",
    label: "How many items",
    options: [
      ["few", "A few (about every 10 books)"],
      ["some", "Some (about every 6 books)"],
      ["lots", "Lots (about every 3 books)"],
    ],
  },
];

/**
 * The shelf on every page: wood, covers or spines, and the items that stand
 * between the books. Items show one kind at a time so the list stays short on a
 * phone; everything chosen stays in view above it, and a tap there takes it off.
 * Saves with saveShelfPrefs(), which refreshes the shelf everywhere.
 */
export function ShelfStyleForm({ prefs }: { prefs: ShelfPrefs }) {
  const saved = {
    finish: prefs.finish,
    display_mode: prefs.display_mode,
    decor_amount: decorAmount(prefs.decor_amount) as string,
  };
  const savedItems = chosenItems(prefs);
  const [values, setValues] = useState(saved);
  const [items, setItems] = useState<ShelfItemId[]>(savedItems);
  const [kindTitle, setKindTitle] = useState<string>(SHELF_ITEM_KINDS[0].title);
  const [result, setResult] = useState<ShelfResult>({});
  const [pending, startTransition] = useTransition();
  const kind = SHELF_ITEM_KINDS.find((k) => k.title === kindTitle) ?? SHELF_ITEM_KINDS[0];
  const changed =
    CHOICES.some(({ key }) => values[key] !== saved[key]) ||
    items.length !== savedItems.length ||
    items.some((id) => !savedItems.includes(id));
  const toggle = (id: ShelfItemId) =>
    setItems((now) => (now.includes(id) ? now.filter((i) => i !== id) : [...now, id]));
  return (
    <form
      className="shelf-style"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () =>
          setResult(await saveShelfPrefs({ ...values, decor_items: items })),
        );
      }}
    >
      <div className="shelf-style-grid">
        {CHOICES.map(({ key, label, options }) => (
          <fieldset key={key}>
            <legend>{label}</legend>
            {options.map(([id, text]) => (
              <label key={id} className="log-check">
                <input
                  type="radio"
                  name={key}
                  value={id}
                  checked={values[key] === id}
                  onChange={() => setValues((v) => ({ ...v, [key]: id }))}
                />
                {text}
              </label>
            ))}
          </fieldset>
        ))}
      </div>

      <div className="avatar-picker shelf-items">
        <h3 id="shelf-items-title" className="shelf-items-title">
          Items on your shelf
        </h3>
        <p className="section-sub">
          Pick as many as you like. They are spread out between your books, and come around again on
          a long shelf. The window is always there, showing the time of day and the season.
        </p>
        {items.length ? (
          <>
            <ul className="shelf-items-chosen" aria-labelledby="shelf-items-title">
              {items.map((id) => (
                <li key={id}>
                  <button
                    type="button"
                    aria-label={`Take off: ${shelfItem(id).label}`}
                    title={`Take off: ${shelfItem(id).label}`}
                    onClick={() => toggle(id)}
                  >
                    <ShelfOrnament id={id} maxWidth={56} maxHeight={52} />
                    <span aria-hidden="true">×</span>
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" className="btn-link" onClick={() => setItems([])}>
              Take everything off
            </button>
          </>
        ) : (
          <p className="tiny">Nothing chosen, so the shelf is just books and the window.</p>
        )}
        <div className="formfield">
          <label htmlFor="shelf-item-kind">Add items from</label>
          <select
            id="shelf-item-kind"
            className="select"
            value={kindTitle}
            onChange={(e) => setKindTitle(e.target.value)}
          >
            {SHELF_ITEM_KINDS.map((k) => (
              <option key={k.title}>{k.title}</option>
            ))}
          </select>
        </div>
        <fieldset key={kind.title}>
          <legend className="sr-only">{kind.title}</legend>
          <div className="avatar-grid">
            {kind.items.map(({ id, label }) => (
              <label key={id} className="avatar-option">
                <input
                  type="checkbox"
                  value={id}
                  checked={items.includes(id)}
                  onChange={() => toggle(id)}
                />
                <span className="shelf-item-picture">
                  <ShelfOrnament id={id} maxWidth={88} maxHeight={84} />
                </span>
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      <div className="avatar-picker-footer">
        <button className="btn-paint" type="submit" disabled={pending || !changed}>
          {pending ? "Saving…" : "Save my shelf"}
        </button>
        {(result.error || result.message) && (
          <p className={result.error ? "notice error" : "notice"} role="status">
            {result.error ?? result.message}
          </p>
        )}
      </div>
    </form>
  );
}
