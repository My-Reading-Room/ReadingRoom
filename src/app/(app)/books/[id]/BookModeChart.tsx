"use client";

import { useState } from "react";

import { ACTIVITY_LABELS } from "@/lib/book-display";
import { bookModeMinutes, READING_MODES } from "@/lib/book-mode-minutes";
import { formatTime } from "@/lib/insights-period";
import { currentReadNumber, readingPasses } from "@/lib/reading-history";
import type { ActivityMode, UserBook } from "@/lib/types";
import type { BookSession } from "@/data/books";

const COLORS: Record<ActivityMode, string> = {
  reading: "#568468",
  audiobook: "#557fa0",
  read_listen: "#b28a56",
};

/** Visible on Book Details for both owned and viewable books; only RLS-visible
 * sessions are passed from the server. Switching a read pass never mixes data. */
export function BookModeChart({ book, sessions }: { book: UserBook; sessions: BookSession[] }) {
  const passes = readingPasses(book);
  const [readNumber, setReadNumber] = useState(() => currentReadNumber(book));
  const selectedPass = passes.some((pass) => pass.number === readNumber)
    ? readNumber
    : passes.at(-1)?.number ?? 1;
  const summary = bookModeMinutes(sessions, { readNumber: selectedPass });
  let offset = 0;
  const wedges = summary.buckets.map((bucket) => {
    const from = offset;
    offset += summary.totalMinutes ? (100 * bucket.minutes) / summary.totalMinutes : 0;
    return `${COLORS[bucket.mode]} ${from}% ${offset}%`;
  });
  return (
    <section className="card soft insight-card book-mode-card">
      <div className="cardhead">
        <div>
          <h3 className="small-title">Reading method breakdown</h3>
          <p className="section-sub">Actual logged minutes only · Read + Listen counted once</p>
        </div>
        {passes.length > 1 && (
          <label className="tiny book-mode-pass-picker">
            Reading pass
            <select
              className="select"
              aria-label="Reading pass for reading method chart"
              value={selectedPass}
              onChange={(e) => setReadNumber(Number(e.target.value))}
            >
              {passes.map((pass) => (
                <option key={pass.number} value={pass.number}>
                  {pass.number === 1 ? "Original read" : `Reread #${pass.number - 1}`}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {summary.totalMinutes > 0 ? (
        <div className="book-mode-layout">
          <div
            className="book-mode-donut"
            role="img"
            aria-label={`Reading method shares: ${summary.buckets.map((b) => `${ACTIVITY_LABELS[b.mode]} ${b.percent}%`).join(", ")}`}
            style={{ background: `conic-gradient(${wedges.join(", ")})` }}
          >
            <span className="book-mode-donut-total" aria-hidden="true">
              {formatTime(summary.totalMinutes)}
              <small>logged</small>
            </span>
          </div>
          <table className="book-mode-table">
            <caption>Reading method time and percentage for the selected reading pass</caption>
            <thead><tr><th scope="col">Method</th><th scope="col">Time</th><th scope="col">Share</th></tr></thead>
            <tbody>
              {READING_MODES.map((mode) => {
                const bucket = summary.buckets.find((b) => b.mode === mode)!;
                return (
                  <tr key={mode}>
                    <th scope="row"><i className="book-mode-dot" style={{ background: COLORS[mode] }} />{ACTIVITY_LABELS[mode]}</th>
                    <td>{formatTime(bucket.minutes)}</td><td>{bucket.percent}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="notice">No timed sessions for this reading pass yet. Log reading or audiobook minutes to see the breakdown.</p>
      )}
      <p className="tiny">{summary.timedSessions} timed {summary.timedSessions === 1 ? "session" : "sessions"} in this pass. Entries without a positive duration do not count toward time shares.</p>
    </section>
  );
}
