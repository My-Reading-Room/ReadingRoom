"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { saveSession, type LogActionState } from "@/app/(app)/log/actions";
import {
  entryKey,
  queuedForm,
  queueReadingLog,
  readQueue,
  type QueuedReadingLog,
} from "@/lib/offline-reading-log";

/**
 * Log Reading's save, with sessions logged offline kept on this device and
 * synced when the connection returns (each exactly once: see
 * sync_reading_session). Finishing a book and editing a session need a
 * connection.
 */
export function useOfflineReadingQueue(owner: string) {
  const [pending, setPending] = useState<QueuedReadingLog[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState("");
  const running = useRef(false);
  const router = useRouter();

  const refresh = useCallback(() => {
    try {
      setPending(readQueue(owner, localStorage));
    } catch {
      setMessage("This device's storage is unavailable, so sessions can't be saved offline.");
    }
  }, [owner]);

  /** Sync waiting entries (or one, re-applied against `bookVersion`), oldest first. */
  const sync = useCallback(
    async (only?: QueuedReadingLog, bookVersion?: string) => {
      if (!navigator.onLine || running.current) return;
      running.current = true;
      setSyncing(true);
      setMessage("");
      let synced = 0;
      try {
        const batch = only ? [only] : readQueue(owner, localStorage).filter((e) => !e.reason);
        // Saving one entry changes its book's version. A later entry queued
        // against the same version only "conflicts" with our own save, so it
        // follows along; any other change still needs the reader.
        const moved = new Map<string, string>();
        for (const entry of batch) {
          const chain = `${entry.fields.bookId}:${entry.fields.bookVersion}`;
          const version = bookVersion ?? moved.get(chain);
          const result = await saveSession({}, queuedForm(entry, version));
          const key = entryKey(owner, entry.operation);
          if (result.message) {
            localStorage.removeItem(key);
            synced++;
            if (result.bookVersion) moved.set(chain, result.bookVersion);
          } else {
            const failed = { operation: entry.operation, fields: entry.fields };
            localStorage.setItem(
              key,
              JSON.stringify({ ...failed, reason: result.error, conflict: result.conflict }),
            );
          }
        }
      } catch {
        setMessage("Sync paused. Your sessions are still saved on this device.");
      } finally {
        running.current = false;
        setSyncing(false);
        refresh();
        if (synced) {
          setMessage(`${synced} reading ${synced === 1 ? "session" : "sessions"} synced.`);
          router.refresh();
        }
      }
    },
    [owner, refresh, router],
  );

  useEffect(() => {
    const online = () => void sync();
    // Deferred: reading device storage during render would mismatch the server HTML.
    const first = window.setTimeout(() => {
      refresh();
      if (navigator.onLine) void sync();
    }, 0);
    window.addEventListener("online", online);
    window.addEventListener("storage", refresh);
    return () => {
      window.clearTimeout(first);
      window.removeEventListener("online", online);
      window.removeEventListener("storage", refresh);
    };
  }, [refresh, sync]);

  // Online but unanswered (a flaky connection fires no "online" event): retry each minute.
  const waiting = pending.some((e) => !e.reason);
  useEffect(() => {
    if (!waiting) return;
    const retry = window.setInterval(() => void sync(), 60_000);
    return () => window.clearInterval(retry);
  }, [waiting, sync]);

  const discard = (entry: QueuedReadingLog) => {
    try {
      localStorage.removeItem(entryKey(owner, entry.operation));
    } catch {
      setMessage("Could not discard this session.");
    }
    refresh();
  };

  /** The form's action: save online, or keep a new session on this device. */
  const submit = async (previous: LogActionState, form: FormData): Promise<LogActionState> => {
    if (form.get("sessionId")) return saveSession(previous, form);
    if (form.get("finishBook") === "on") {
      // The finish and its session save together; a half-queued finish can't be.
      if (!navigator.onLine) return { error: "Connect to the internet to finish this book." };
      // Only labels the calculated finish time (e.g. 21:40 America/Chicago).
      form.set("finishedZone", Intl.DateTimeFormat().resolvedOptions().timeZone || "");
      try {
        return await saveSession(previous, form);
      } catch {
        return {
          error:
            "Couldn't confirm the finish was saved. Reload the page to check before trying again.",
        };
      }
    }
    const operation = crypto.randomUUID();
    form.set("operation", operation);
    form.set("queueOwner", owner);
    if (navigator.onLine) {
      try {
        return await saveSession(previous, form);
      } catch {
        // No answer: it may or may not have saved. Queued under the same
        // operation id, the retry returns the session if it did.
      }
    }
    try {
      queueReadingLog(owner, form, localStorage, operation, new Date().toISOString());
    } catch (error) {
      return {
        error:
          error instanceof Error && error.message.startsWith("Choose")
            ? error.message
            : "Couldn't save this session on this device either. Keep the details and try again.",
      };
    }
    refresh();
    return {
      message: navigator.onLine
        ? "Couldn't reach Reading Room. Session saved on this device; it syncs automatically."
        : "You're offline. Session saved on this device; it syncs when you reconnect.",
    };
  };

  return { submit, pending, syncing, message, sync, discard };
}
