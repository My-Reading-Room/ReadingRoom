"use client";

import { useState, useTransition } from "react";

import { saveShelfPrefs, type ShelfResult } from "@/app/(app)/shelf/actions";
import type { ShelfPrefs } from "@/lib/shelf";

// Saved values (shelf_settings) and how they read here.
const CHOICES: { key: keyof ShelfPrefs; label: string; options: [string, string][] }[] = [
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
    key: "decor",
    label: "Decorations",
    options: [
      ["cozy", "Cat and plant"],
      ["plant", "Plants"],
      ["minimal", "Nothing"],
    ],
  },
];

/**
 * The shelf on every page: wood, covers or spines, and decorations. Saves with
 * the existing saveShelfPrefs(), which refreshes the shelf everywhere.
 */
export function ShelfStyleForm({ prefs }: { prefs: ShelfPrefs }) {
  const [values, setValues] = useState(prefs);
  const [result, setResult] = useState<ShelfResult>({});
  const [pending, startTransition] = useTransition();
  const changed = CHOICES.some(({ key }) => values[key] !== prefs[key]);
  return (
    <form
      className="shelf-style"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => setResult(await saveShelfPrefs(values)));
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
