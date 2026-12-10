"use client";

import Link from "next/link";
import { useState } from "react";

import type { useOfflineReadingQueue } from "@/hooks/useOfflineReadingQueue";

type Queue = ReturnType<typeof useOfflineReadingQueue>;

/** Sessions saved on this device that haven't synced yet. */
export function OfflineReadingQueue({
  queue,
  bookVersions,
  titles,
}: {
  queue: Queue;
  /** Each book's current version, to re-apply a log after the book changed. */
  bookVersions: ReadonlyMap<string, string>;
  titles: ReadonlyMap<string, string>;
}) {
  // The operation awaiting a second click to apply or discard (no browser dialogs).
  const [confirming, setConfirming] = useState<{ op: string; action: "apply" | "discard" }>();
  if (!queue.pending.length && !queue.message) return null;

  return (
    <section className="offline-queue" aria-label="Sessions waiting to sync">
      <h3 className="small-title">Saved on this device</h3>
      {queue.message && (
        <p className="notice" role="status">
          {queue.message}
        </p>
      )}
      {queue.pending.length > 0 && (
        <p className="tiny">
          {queue.pending.length}{" "}
          {queue.pending.length === 1 ? "session hasn't" : "sessions haven't"} synced. They&apos;re
          deleted if you log out first.
        </p>
      )}
      {queue.pending.map((entry) => {
        const f = entry.fields;
        const current = bookVersions.get(f.bookId);
        const asking = confirming?.op === entry.operation ? confirming.action : null;
        return (
          <div className="session-line queued-session" key={entry.operation}>
            <p>
              <strong>{titles.get(f.bookId) ?? "A book no longer in your library"}</strong> ·{" "}
              {f.date} · {f.minutes} min
              {f.method === "pages" && f.endingPage ? ` · to p. ${f.endingPage}` : ""}
              {f.method === "percent" && f.endingPercent ? ` · to ${f.endingPercent}%` : ""}
            </p>
            {entry.reason && (
              <p className="notice warn" role="status">
                {entry.reason}
              </p>
            )}
            {asking === "apply" && (
              <p className="tiny">
                The book has changed since this was saved. Apply it on top of the book&apos;s
                current progress?
              </p>
            )}
            {asking === "discard" && <p className="tiny">Delete this session from this device?</p>}
            <div className="toolbar">
              {asking ? (
                <>
                  <button
                    type="button"
                    className={`btn sm ${asking === "discard" ? "danger" : "primary"}`}
                    disabled={queue.syncing}
                    onClick={() => {
                      setConfirming(undefined);
                      if (asking === "discard") queue.discard(entry);
                      else void queue.sync(entry, current);
                    }}
                  >
                    {asking === "discard" ? "Delete it" : "Apply it"}
                  </button>
                  <button type="button" className="btn sm" onClick={() => setConfirming(undefined)}>
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  {entry.conflict && (
                    <Link
                      className="btn sm"
                      href={`/log?${new URLSearchParams({ date: f.date, book: f.bookId })}`}
                    >
                      Check the book&apos;s progress
                    </Link>
                  )}
                  <button
                    type="button"
                    className="btn sm"
                    disabled={queue.syncing || (entry.conflict && !current)}
                    onClick={() =>
                      entry.conflict
                        ? setConfirming({ op: entry.operation, action: "apply" })
                        : void queue.sync(entry)
                    }
                  >
                    {entry.conflict ? "Apply to current progress" : "Retry sync"}
                  </button>
                  <button
                    type="button"
                    className="btn sm"
                    disabled={queue.syncing}
                    onClick={() => setConfirming({ op: entry.operation, action: "discard" })}
                  >
                    Discard
                  </button>
                </>
              )}
            </div>
          </div>
        );
      })}
    </section>
  );
}
