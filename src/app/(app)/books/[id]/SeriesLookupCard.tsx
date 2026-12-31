"use client";

import { useState, useTransition } from "react";

import { seriesLabel } from "@/lib/series-shelf";
import type { UserBook } from "@/lib/types";

import { applySeriesDetails } from "./lookup-actions";

/** Fill a book's missing series name or number from Hardcover. */
export function SeriesLookupCard({ book }: { book: UserBook }) {
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, startTransition] = useTransition();
  const label = seriesLabel(book);

  return (
    <section className="card soft">
      <div className="cardhead">
        <div>
          <h3 className="small-title">Series details</h3>
          <p className="section-sub">
            {label ? `In ${label}.` : "No series recorded."} Fill a missing series or number from
            Hardcover; values you entered are kept.
          </p>
        </div>
        <button
          type="button"
          className="btn sm"
          disabled={busy}
          onClick={() =>
            startTransition(async () => {
              setNotice(null);
              const r = await applySeriesDetails(book.id);
              setNotice({ text: r.error ?? r.message ?? "", error: Boolean(r.error) });
            })
          }
        >
          {busy ? "Looking up…" : "Fill from Hardcover"}
        </button>
      </div>
      {notice?.text && (
        <div
          className={`notice ${notice.error ? "error" : ""}`}
          role={notice.error ? "alert" : "status"}
        >
          {notice.text}
        </div>
      )}
    </section>
  );
}
