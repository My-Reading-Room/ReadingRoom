import "server-only";

import { sessionBookChoices } from "@/lib/session-book-picker";
import type { IsoDate, ReadingSession, UserBook } from "@/lib/types";
import { requireUser } from "@/utils/supabase/server";

import { fetchAllRows } from "./fetch-all";

export const LOG_BOOK_COLUMNS =
  "id,title,author,status,page_count,current_page,read_history,started_on,finished_on,cover_url,updated_at,edition_id,rating";
export const LOG_SESSION_COLUMNS =
  "id,user_book_id,edition_id,session_date,duration_minutes,pages_read,activity_mode,log_type,read_number,start_page,end_page,audio_start_minute,audio_end_minute,start_local_time,created_at,progress_start_percent,progress_end_percent,progress_edition_page_count,estimated_pages";

export type LogBook = Pick<
  UserBook,
  | "id"
  | "title"
  | "author"
  | "status"
  | "page_count"
  | "current_page"
  | "read_history"
  | "started_on"
  | "finished_on"
  | "cover_url"
  | "updated_at"
  | "rating"
  | "edition_id"
>;

export type LogSession = Pick<
  ReadingSession,
  | "id"
  | "user_book_id"
  | "edition_id"
  | "session_date"
  | "duration_minutes"
  | "pages_read"
  | "activity_mode"
  | "log_type"
  | "read_number"
  | "start_page"
  | "end_page"
  | "audio_start_minute"
  | "audio_end_minute"
  | "start_local_time"
  | "created_at"
  | "progress_start_percent"
  | "progress_end_percent"
  | "progress_edition_page_count"
  | "estimated_pages"
>;

/** A session opened for editing, with its private note. */
export type EditingSession = LogSession & { notes: string };

/**
 * Everything the Log Reading page needs, for the signed-in reader only. Without
 * a requested book, the first currently-reading book is selected (as in legacy).
 * With `editId`, that session (and its book) is opened for editing.
 */
export async function getLogData(
  date: IsoDate,
  bookId: string | null,
  editId: string | null = null,
) {
  const { supabase, claims } = await requireUser();
  const userId = claims.sub;
  const books = await fetchAllRows((from, to) =>
    supabase
      .from("library_books")
      .select(LOG_BOOK_COLUMNS)
      .eq("user_id", userId)
      .order("id")
      .range(from, to)
      .overrideTypes<LogBook[], { merge: false }>(),
  );
  let editing: EditingSession | null = null;
  if (editId) {
    const [{ data: row }, { data: note }] = await Promise.all([
      supabase
        .from("reading_sessions")
        .select(LOG_SESSION_COLUMNS)
        .eq("id", editId)
        .eq("user_id", userId)
        .maybeSingle()
        .overrideTypes<LogSession, { merge: false }>(),
      supabase
        .from("reading_session_private_notes")
        .select("note")
        .eq("session_id", editId)
        .maybeSingle(),
    ]);
    if (row) {
      editing = { ...row, notes: note?.note ?? "" };
      bookId = row.user_book_id;
    }
  }
  const selected =
    (bookId ? books.find((b) => b.id === bookId) : sessionBookChoices(books, "reading")[0]) ?? null;

  const [daySessions, bookSessions] = await Promise.all([
    fetchAllRows((from, to) =>
      supabase
        .from("reading_sessions")
        .select(LOG_SESSION_COLUMNS)
        .eq("user_id", userId)
        .eq("session_date", date)
        .order("id")
        .range(from, to)
        .overrideTypes<LogSession[], { merge: false }>(),
    ),
    selected
      ? fetchAllRows((from, to) =>
          supabase
            .from("reading_sessions")
            .select(LOG_SESSION_COLUMNS)
            .eq("user_id", userId)
            .eq("user_book_id", selected.id)
            .order("id")
            .range(from, to)
            .overrideTypes<LogSession[], { merge: false }>(),
        )
      : Promise.resolve([] as LogSession[]),
  ]);
  return { userId, books, selected, daySessions, bookSessions, editing };
}
