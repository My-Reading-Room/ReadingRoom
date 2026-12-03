export type QueuedReadingLog = {
  operation: string;
  fields: Record<string, string>;
  reason?: string;
  conflict?: boolean;
};
const prefix = "rr-offline-reading-v1:";
const key = (owner: string) => `${prefix}${owner}:`;
export function deviceHasPendingLogs(storage: Storage) {
  return Array.from({ length: storage.length }, (_, i) => storage.key(i)).some((k) =>
    k?.startsWith(prefix),
  );
}
export const entryKey = (owner: string, operation: string) => key(owner) + operation;

export function readQueue(owner: string, storage: Storage) {
  const queue: QueuedReadingLog[] = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (!k?.startsWith(key(owner))) continue;
    try {
      const row = JSON.parse(storage.getItem(k) ?? "null") as QueuedReadingLog | null;
      if (
        row?.operation === k.slice(key(owner).length) &&
        row.fields?.queueOwner === owner &&
        typeof row.fields.queuedAt === "string" &&
        typeof row.fields.bookId === "string"
      )
        queue.push(row);
    } catch {
      // A malformed unrelated slot must not block synchronization.
    }
  }
  return queue.sort(
    (a, b) =>
      a.fields.queuedAt.localeCompare(b.fields.queuedAt) || a.operation.localeCompare(b.operation),
  );
}

export function queueReadingLog(
  owner: string,
  form: FormData,
  storage: Storage,
  operation: string,
  queuedAt: string,
) {
  const fields: Record<string, string> = {};
  for (const [k, v] of form.entries())
    if (typeof v === "string" && !k.startsWith("$") && k !== "notes") fields[k] = v;
  if (!fields.bookId || !fields.bookVersion || fields.sessionId)
    throw new Error("Choose a book before queueing a new session.");
  const entry = {
    operation,
    fields: { ...fields, queueOwner: owner, operation, queuedAt },
  };
  storage.setItem(entryKey(owner, operation), JSON.stringify(entry));
  return entry;
}

export function queuedForm(entry: QueuedReadingLog, refreshedVersion?: string) {
  const form = new FormData();
  for (const [k, v] of Object.entries(entry.fields)) form.set(k, v);
  if (refreshedVersion) form.set("bookVersion", refreshedVersion);
  return form;
}
