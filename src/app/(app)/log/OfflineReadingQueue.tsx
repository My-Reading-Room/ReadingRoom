"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  entryKey,
  queuedForm,
  queueReadingLog,
  readQueue,
  type QueuedReadingLog,
} from "@/lib/offline-reading-log";
import { saveSession } from "./actions";

export function useOfflineReadingQueue(owner: string, bookVersions: ReadonlyMap<string, string>) {
  const [pending, setPending] = useState<QueuedReadingLog[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const syncing = useRef(false);
  const router = useRouter();
  const refresh = useCallback(() => {
    try {
      setPending(readQueue(owner, localStorage));
    } catch {
      setMessage("Device storage is unavailable.");
    }
  }, [owner]);
  const sync = useCallback(
    async (individual?: QueuedReadingLog, version?: string) => {
      if (!navigator.onLine || syncing.current) return;
      syncing.current = true;
      setBusy(true);
      try {
        const batch = individual
          ? [individual]
          : readQueue(owner, localStorage).filter((row) => !row.reason);
        let count = 0;
        for (const entry of batch) {
          const result = await saveSession({}, queuedForm(entry, version));
          const key = entryKey(owner, entry.operation);
          if (result.message) {
            localStorage.removeItem(key);
            count++;
          } else if (result.error) {
            localStorage.setItem(
              key,
              JSON.stringify({ ...entry, reason: result.error, conflict: result.conflict }),
            );
          }
        }
        if (count) {
          setMessage(`${count} reading ${count === 1 ? "session" : "sessions"} synced.`);
          router.refresh();
        }
      } catch {
        setMessage("Sync paused. Your pending logs are still on this device.");
      } finally {
        syncing.current = false;
        setBusy(false);
        refresh();
      }
    },
    [owner, refresh, router],
  );
  useEffect(() => {
    const onOnline = () => {
      void sync();
    };
    const t = window.setTimeout(() => {
      refresh();
      if (navigator.onLine) void sync();
    }, 0);
    window.addEventListener("online", onOnline);
    window.addEventListener("storage", refresh);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("storage", refresh);
    };
  }, [refresh, sync]);
  const enqueue = (fields: FormData, operation: string) => {
    try {
      queueReadingLog(owner, fields, localStorage, operation, new Date().toISOString());
      setMessage("Saved on this device. The reading log will sync when you reconnect.");
      refresh();
      return true;
    } catch (e) {
      setMessage(
        e instanceof Error && e.message.startsWith("Choose")
          ? e.message
          : "Could not save a pending log on this device.",
      );
      return false;
    }
  };
  const ui = (pending.length > 0 || message) && (
    <section className="card settings-row">
      <h2 className="small-title">Offline reading logs</h2>
      {message && <p role="status">{message}</p>}
      {pending.length > 0 && <p>{pending.length} unsynced on this device</p>}
      {pending.map((entry) => {
        const currentVersion = bookVersions.get(entry.fields.bookId);
        return (
          <div className="series-card" key={entry.operation}>
            <p>
              {entry.fields.date} · {entry.fields.minutes} min
              {entry.fields.endingPage ? ` · Ending page ${entry.fields.endingPage}` : ""}
            </p>
            {entry.reason && <p role="status">{entry.reason}</p>}
            <div className="toolbar">
              {entry.conflict && (
                <a
                  href={`/log?date=${encodeURIComponent(entry.fields.date)}&book=${encodeURIComponent(entry.fields.bookId)}`}
                >
                  Review book progress
                </a>
              )}
              <button
                type="button"
                className="btn sm"
                disabled={busy || (entry.conflict && !currentVersion)}
                onClick={() => {
                  if (
                    entry.conflict &&
                    !window.confirm(
                      "Apply this log using the latest book progress shown on the reading log?",
                    )
                  )
                    return;
                  void sync(entry, entry.conflict ? currentVersion : undefined);
                }}
              >
                {entry.conflict ? "Apply against current progress" : "Retry sync"}
              </button>
              <button
                type="button"
                className="btn sm"
                disabled={busy}
                onClick={() => {
                  if (!window.confirm("Discard this pending reading log from this device?")) return;
                  try {
                    localStorage.removeItem(entryKey(owner, entry.operation));
                    refresh();
                  } catch {
                    setMessage("Could not discard this log.");
                  }
                }}
              >
                Discard
              </button>
            </div>
          </div>
        );
      })}
    </section>
  );
  const submit = async (previous: Awaited<ReturnType<typeof saveSession>>, fields: FormData) => {
    if (fields.get("sessionId")) return saveSession(previous, fields);
    // Completion changes a book and an optional review in a single DB transaction.
    // Never queue a partial offline session that would later omit those effects.
    if (fields.get("finishBook") === "on") {
      if (!navigator.onLine) return { error: "Connect to the internet before finishing this book." };
      try { return await saveSession(previous, fields); }
      catch { return { error: "Completion not confirmed. Refresh the book before retrying to avoid a duplicate session." }; }
    }
    const operation = crypto.randomUUID();
    fields.set("operation", operation);
    fields.set("queueOwner", owner);
    if (navigator.onLine) {
      try {
        return await saveSession(previous, fields);
      } catch {
        /* A lost response may follow a commit. Retry using the same operation ID. */
      }
    }
    return enqueue(fields, operation)
      ? { message: "Session queued for sync." }
      : { error: "Could not save this reading session on this device." };
  };
  return { submit, ui };
}
