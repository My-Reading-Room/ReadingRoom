/**
 * Reading sessions logged without a connection wait in localStorage, one key
 * per operation id, until they sync (Cy's PR #51 offline queue). Keys are
 * per account so a shared device never syncs one reader's log as another;
 * signing out clears them (useSignOut warns first).
 */
export type QueuedReadingLog = {
  operation: string;
  fields: Record<string, string>;
  /** Why the last sync attempt failed; such entries wait for the reader. */
  reason?: string;
  /** The book changed since this was queued; the reader must re-apply it. */
  conflict?: boolean;
};

const PREFIX = "rr-offline-reading-v1:";
const ownerPrefix = (owner: string) => `${PREFIX}${owner}:`;
export const entryKey = (owner: string, operation: string) => ownerPrefix(owner) + operation;

/** Any account's logs waiting on this device. */
export function deviceHasPendingLogs(storage: Storage) {
  for (let i = 0; i < storage.length; i++) if (storage.key(i)?.startsWith(PREFIX)) return true;
  return false;
}

/** This reader's queued logs, oldest first. Malformed entries are skipped. */
export function readQueue(owner: string, storage: Storage): QueuedReadingLog[] {
  const queue: QueuedReadingLog[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(ownerPrefix(owner))) continue;
    try {
      const row = JSON.parse(storage.getItem(key) ?? "null") as QueuedReadingLog | null;
      if (
        row?.operation === key.slice(ownerPrefix(owner).length) &&
        row.fields?.queueOwner === owner &&
        typeof row.fields.queuedAt === "string" &&
        typeof row.fields.bookId === "string"
      )
        queue.push(row);
    } catch {
      // A malformed slot must not block the rest from syncing.
    }
  }
  return queue.sort(
    (a, b) =>
      a.fields.queuedAt.localeCompare(b.fields.queuedAt) || a.operation.localeCompare(b.operation),
  );
}

/** Save a new session's form on this device. Edits and finishes can't be queued. */
export function queueReadingLog(
  owner: string,
  form: FormData,
  storage: Storage,
  operation: string,
  queuedAt: string,
): QueuedReadingLog {
  const fields: Record<string, string> = {};
  for (const [k, v] of form.entries())
    if (typeof v === "string" && !k.startsWith("$")) fields[k] = v;
  if (!fields.bookId || !fields.bookVersion || fields.sessionId || fields.finishBook)
    throw new Error("Choose a book before saving a session offline.");
  const entry = { operation, fields: { ...fields, queueOwner: owner, operation, queuedAt } };
  storage.setItem(entryKey(owner, operation), JSON.stringify(entry));
  return entry;
}

/** The form to replay; bookVersion replaced when the reader re-applies a conflict. */
export function queuedForm(entry: QueuedReadingLog, bookVersion?: string) {
  const form = new FormData();
  for (const [k, v] of Object.entries(entry.fields)) form.set(k, v);
  if (bookVersion) form.set("bookVersion", bookVersion);
  return form;
}
