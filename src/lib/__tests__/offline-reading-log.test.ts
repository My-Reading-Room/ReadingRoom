import { describe, expect, test } from "vitest";

import {
  deviceHasPendingLogs,
  queuedForm,
  queueReadingLog,
  readQueue,
} from "@/lib/offline-reading-log";

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
    clear: () => data.clear(),
  };
}
const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};
const session = { bookId: "b1", bookVersion: "v1", date: "2026-12-01", minutes: "20" };

describe("offline reading queue", () => {
  test("keeps each reader's logs apart, oldest first", () => {
    const storage = memoryStorage();
    queueReadingLog("a", form(session), storage, "op2", "2026-12-01T10:00:00Z");
    queueReadingLog("a", form(session), storage, "op1", "2026-12-01T09:00:00Z");
    queueReadingLog("b", form(session), storage, "op3", "2026-12-01T08:00:00Z");
    expect(readQueue("a", storage).map((e) => e.operation)).toEqual(["op1", "op2"]);
    expect(readQueue("b", storage).map((e) => e.operation)).toEqual(["op3"]);
    expect(deviceHasPendingLogs(storage)).toBe(true);
  });
  test("ignores tampered or malformed slots", () => {
    const storage = memoryStorage();
    queueReadingLog("a", form(session), storage, "op1", "2026-12-01T09:00:00Z");
    // Copied under another reader's key: its owner field no longer matches.
    storage.setItem("rr-offline-reading-v1:b:op1", storage.getItem("rr-offline-reading-v1:a:op1")!);
    storage.setItem("rr-offline-reading-v1:a:bad", "{not json");
    expect(readQueue("b", storage)).toEqual([]);
    expect(readQueue("a", storage)).toHaveLength(1);
  });
  test("won't queue edits, finishes, or a session without a book version", () => {
    const storage = memoryStorage();
    const at = "2026-12-01T09:00:00Z";
    expect(() =>
      queueReadingLog("a", form({ ...session, sessionId: "s" }), storage, "x", at),
    ).toThrow();
    expect(() =>
      queueReadingLog("a", form({ ...session, finishBook: "on" }), storage, "x", at),
    ).toThrow();
    expect(() =>
      queueReadingLog("a", form({ ...session, bookVersion: "" }), storage, "x", at),
    ).toThrow();
    expect(deviceHasPendingLogs(storage)).toBe(false);
  });
  test("replays the saved form, optionally against a newer book version", () => {
    const storage = memoryStorage();
    const entry = queueReadingLog("a", form(session), storage, "op1", "2026-12-01T09:00:00Z");
    expect(queuedForm(entry).get("bookVersion")).toBe("v1");
    expect(queuedForm(entry, "v2").get("bookVersion")).toBe("v2");
    expect(queuedForm(entry).get("queuedAt")).toBe("2026-12-01T09:00:00Z");
  });
});
