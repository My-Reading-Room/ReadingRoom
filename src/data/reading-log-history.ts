import "server-only";

import { fetchAllRows } from "@/data/fetch-all";
import { LOG_SESSION_COLUMNS, type LogSession } from "@/data/log";
import { historyStartDate, type HistoryPeriod } from "@/lib/reading-log-history";
import { requireUser } from "@/utils/supabase/server";

export const HISTORY_PAGE_SIZE = 40;

type HistoryBook = {
  id: string;
  title: string;
  author: string;
  cover_url: string | null;
};

/**
 * One page of the reader's sessions across days (Cy's PR #51, Batch 01).
 * Filtered to the signed-in reader here; RLS is the second boundary.
 */
export async function getReadingLogHistory({
  today,
  period,
  bookId,
  mode,
  page,
}: {
  today: string;
  period: HistoryPeriod;
  bookId: string | null;
  mode: "all" | "reading" | "audiobook" | "read_listen";
  page: number;
}) {
  const { supabase, claims } = await requireUser();
  const books = await fetchAllRows((from, to) =>
    supabase
      .from("library_books")
      .select("id,title,author,cover_url")
      .eq("user_id", claims.sub)
      .order("title")
      .order("id")
      .range(from, to)
      .overrideTypes<HistoryBook[], { merge: false }>(),
  );
  const selectedBook = bookId && books.some((b) => b.id === bookId) ? bookId : null;
  const since = historyStartDate(today, period);
  let query = supabase
    .from("reading_sessions")
    .select(LOG_SESSION_COLUMNS, { count: "exact" })
    .eq("user_id", claims.sub);
  if (selectedBook) query = query.eq("user_book_id", selectedBook);
  if (mode !== "all") query = query.eq("activity_mode", mode);
  if (since) query = query.gte("session_date", since);
  const start = (page - 1) * HISTORY_PAGE_SIZE;
  const { data, count, error } = await query
    .order("session_date", { ascending: false })
    // Within a day, by when reading started (unknown starts last), then entry order.
    .order("start_local_time", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(start, start + HISTORY_PAGE_SIZE - 1)
    .overrideTypes<LogSession[], { merge: false }>();
  if (error) throw new Error("Could not load reading history.");
  return { books, selectedBook, sessions: data ?? [], total: count ?? 0 };
}
