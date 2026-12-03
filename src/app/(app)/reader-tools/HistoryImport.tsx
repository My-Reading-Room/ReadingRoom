"use client";

import { startTransition, useActionState } from "react";
import { importReaderHistory } from "./actions";

export function HistoryImport({ kind }: { kind: "goodreads" | "goal" }) {
  const [state, dispatch, pending] = useActionState(importReaderHistory, {});
  return (
    <section className="card settings-row">
      <h2 className="section-title">
        {kind === "goodreads"
          ? "Import Goodreads activity"
          : "Import missing historical annual goals"}
      </h2>
      <p className="tiny">
        {kind === "goodreads"
          ? "Choose activity.json. Timeline actions are private and do not change books, reading logs or completion dates."
          : "Choose an annual goals JSON export. Only missing completed calendar years are eligible."}
      </p>
      <form
        className="formfield"
        onSubmit={(event) => {
          event.preventDefault();
          const submitter = (event.nativeEvent as SubmitEvent).submitter;
          const form = new FormData(event.currentTarget, submitter);
          startTransition(() => dispatch(form));
        }}
      >
        <input type="hidden" name="kind" value={kind} />
        <input type="hidden" name="fingerprint" value={state.fingerprint ?? ""} />
        <label>
          JSON export{" "}
          <input
            className="input"
            type="file"
            name="file"
            accept=".json,application/json"
            required
          />
        </label>
        <div className="toolbar">
          <button
            className="btn"
            type="submit"
            name="intent-save"
            value="preview"
            disabled={pending}
          >
            Preview
          </button>
          <button
            className="btn primary"
            type="submit"
            name="intent-save"
            value="save"
            disabled={pending || !(state.preview?.length || state.goals?.length)}
          >
            Save import
          </button>
        </div>
      </form>
      {state.error && <p role="alert">{state.error}</p>}
      {state.message && <p role="status">{state.message}</p>}
      {state.goals?.map((g) => (
        <p key={g.year}>
          {g.year} · {g.books} books
        </p>
      ))}
      {state.preview && (
        <details>
          <summary>Review matching and timestamps</summary>
          <ul>
            {state.preview.map((p) => (
              <li key={p.key}>
                {p.time} · {p.action} · {p.title ?? "Book title absent from export"}
                {p.bookId ? " · Matched" : " · Unmatched"}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
