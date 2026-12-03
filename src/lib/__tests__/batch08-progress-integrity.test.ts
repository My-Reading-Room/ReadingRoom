import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";

import { sessionPageStart } from "@/lib/session-page-progress";

const bookId = "aaaaaaaa-1111-4000-8000-000000000001";
const source = {
  id: bookId,
  status: "reading",
  current_page: 100,
  started_on: "2026-11-01",
  read_history: [{ number: 1, status: "reading", started_on: "2026-11-01" }],
};
const history = [
  {
    id: "s1",
    user_book_id: bookId,
    read_number: 1,
    session_date: "2026-11-15",
    created_at: "2026-11-15T08:00:00Z",
    log_type: "pages",
    start_page: 50,
    end_page: 100,
  },
];

test("The Log form uses the saved book checkpoint after a latest-session deletion", () => {
  const result = sessionPageStart(source, history, {
    date: "2026-11-20",
    readNumber: 1,
    currentPass: 1,
  });
  assert.equal(result.startPage, 100);
  assert.equal(result.source, "book");
  assert.equal(result.hasLaterSessions, false);
});

test("A manual Book details page overrides session history, even after deletion", () => {
  const result = sessionPageStart({ ...source, current_page: 210 }, history, {
    date: "2026-11-20",
    readNumber: 1,
    currentPass: 1,
  });
  assert.equal(result.startPage, 210);
  assert.equal(result.source, "book");
});

test("Old-pass edits do not mistake the current reread page for earlier pass progress", () => {
  const result = sessionPageStart({ ...source, current_page: 270 }, history, {
    date: "2026-11-20",
    readNumber: 1,
    currentPass: 2,
  });
  assert.equal(result.startPage, 100);
  assert.equal(result.source, "previous-session");
});

test("Legacy sessions with no page endpoints never invent a starting page", () => {
  const result = sessionPageStart(source, [{
    ...history[0], start_page: null, end_page: null,
  }], { date: "2026-11-20", readNumber: 1, currentPass: 2 });
  assert.equal(result.startPage, null);
  assert.equal(result.source, "unknown");
});

test("The Batch 08 migration forbids raw edits and provides atomic history updates", () => {
  const sql = readFileSync("supabase/migrations/20261202030000_session_progress_integrity.sql", "utf8");
  assert.match(sql, /revoke insert, update, delete on public\.reading_sessions from authenticated/i);
  assert.match(sql, /revoke insert, update, delete on public\.reading_progress_checkpoints from authenticated/i);
  assert.match(sql, /create function public\.save_read_history_atomic\(/i);
  assert.match(sql, /for update of b/i);
  assert.match(sql, /v_book\.progress_session_id = v_old\.id/);
  assert.match(sql, /security definer/i);
  assert.doesNotMatch(sql, /drop table public\.reading_sessions/i);
});
