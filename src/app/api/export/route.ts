// Download the signed-in reader's own data (#16): ?format=json (full backup) or csv (books).
import { NextResponse, type NextRequest } from "next/server";

import { fetchAllRows } from "@/data/fetch-all";
import { booksToCsv } from "@/lib/export";
import { guardApiRequest, jsonError } from "@/utils/api/route";
import { createClient } from "@/utils/supabase/server";

export async function GET(request: NextRequest) {
  const guard = await guardApiRequest({ bucket: "export", limit: 10, windowMs: 60_000 });
  if ("response" in guard) return guard.response;
  const format = request.nextUrl.searchParams.get("format");
  if (format !== "json" && format !== "csv")
    return jsonError(400, "invalid_parameters", "Choose json or csv.");

  const supabase = await createClient();
  const me = guard.userId;
  // Every query is scoped to the reader's own rows: never other people's records.
  const all = <T>(table: "user_books" | "chapter_boundaries") =>
    fetchAllRows<T>(
      (from, to) =>
        supabase.from(table).select("*").eq("user_id", me).order("id").range(from, to) as never,
    );
  const today = new Date().toISOString().slice(0, 10);
  const headers = (name: string, type: string) => ({
    "Content-Type": type,
    "Content-Disposition": `attachment; filename="${name}"`,
    "Cache-Control": "private, no-store",
  });

  const books = await all<Record<string, unknown>>("user_books");
  if (format === "csv") {
    return new NextResponse(booksToCsv(books), {
      headers: headers(`reading-room-books-${today}.csv`, "text/csv; charset=utf-8"),
    });
  }
  const [
    sessionRows,
    chapters,
    profile,
    goals,
    goalHistory,
    shelf,
    personalShelves,
    personalShelfBooks,
    sessionEditions,
    seriesPreferences,
    bookNotes,
    readerTools,
    reviews,
  ] = await Promise.all([
    fetchAllRows((from, to) =>
      supabase
        .from("reading_sessions")
        .select("*,reading_session_private_notes(note)")
        .eq("user_id", me)
        .order("id")
        .range(from, to),
    ),
    all("chapter_boundaries"),
    supabase
      .from("profiles")
      .select("*")
      .eq("id", me)
      .single()
      .then((r) => r.data),
    supabase
      .from("reading_goals")
      .select("*")
      .eq("user_id", me)
      .then((r) => r.data ?? []),
    supabase
      .from("reading_goal_history")
      .select("*")
      .eq("user_id", me)
      .then((r) => r.data ?? []),
    supabase
      .from("shelf_settings")
      .select("*")
      .eq("user_id", me)
      .maybeSingle()
      .then((r) => r.data),
    fetchAllRows((from, to) =>
      supabase.from("personal_shelves").select("*").eq("user_id", me).order("id").range(from, to),
    ),
    fetchAllRows((from, to) =>
      supabase
        .from("personal_shelf_books")
        .select("*")
        .order("shelf_id")
        .order("book_id")
        .range(from, to),
    ),
    fetchAllRows((from, to) =>
      supabase.from("reading_session_editions").select("*").order("session_id").range(from, to),
    ),
    fetchAllRows((from, to) =>
      supabase
        .from("series_preferences")
        .select("*")
        .eq("user_id", me)
        .order("series_key")
        .range(from, to),
    ),
    fetchAllRows((from, to) =>
      supabase
        .from("book_private_notes")
        .select("book_id,note")
        .eq("user_id", me)
        .order("book_id")
        .range(from, to),
    ),
    fetchAllRows((from, to) =>
      supabase
        .from("reader_tool_entries")
        .select("*")
        .eq("user_id", me)
        .order("kind")
        .order("entry_key")
        .range(from, to),
    ),
    fetchAllRows((from, to) =>
      supabase.from("book_reviews").select("*").eq("user_id", me).order("book_id").range(from, to),
    ),
  ]);
  const privateNotes = new Map(bookNotes.map((row) => [row.book_id, row.note]));
  const backup = {
    exported_at: new Date().toISOString(),
    profile,
    books: books.map((book) => ({ ...book, notes: privateNotes.get(String(book.id)) ?? "" })),
    sessions: sessionRows.map(({ reading_session_private_notes: privateNote, ...session }) => ({
      ...session,
      notes: privateNote?.note ?? session.notes,
    })),
    chapters,
    goals,
    goalHistory,
    shelf,
    personalShelves,
    personalShelfBooks,
    sessionEditions,
    seriesPreferences,
    readerTools,
    reviews,
  };
  return new NextResponse(JSON.stringify(backup, null, 2), {
    headers: headers(`reading-room-backup-${today}.json`, "application/json"),
  });
}
