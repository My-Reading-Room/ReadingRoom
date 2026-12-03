import "server-only";

import { notFound } from "next/navigation";

import type { ChapterRow } from "@/lib/chapter-edits";
import type { ReadingSession, UserBook } from "@/lib/types";
import { requireUser } from "@/utils/supabase/server";

import { fetchAllRows } from "./fetch-all";

export type BookSession = Pick<
  ReadingSession,
  | "id"
  | "user_book_id"
  | "session_date"
  | "duration_minutes"
  | "pages_read"
  | "activity_mode"
  | "read_number"
  | "log_type"
  | "start_page"
  | "end_page"
  | "created_at"
  | "estimated_pages"
>;

export type BookDetail = {
  book: UserBook;
  /** Only the owner edits; a partner with a full share sees it read-only. */
  editable: boolean;
  sessions: BookSession[];
  chapters: ChapterRow[];
};

const isUuid = (value: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

/**
 * One book plus its sessions. RLS decides visibility: the owner, or a reader
 * the owner shared a full profile with. Anything else is a 404, so the page
 * doesn't reveal whether a book id exists.
 */
export async function getBookDetail(id: string): Promise<BookDetail> {
  if (!isUuid(id)) notFound();
  const { supabase, claims } = await requireUser();

  const { data: book, error } = await supabase
    .from("user_books")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!book) notFound();

  const editable = book.user_id === claims.sub;
  const [sessions, chapters, privateNote] = await Promise.all([
    fetchAllRows((from, to) =>
      supabase
        .from("reading_sessions")
        .select(
          "id,user_book_id,session_date,duration_minutes,pages_read,activity_mode,read_number,log_type,start_page,end_page,created_at,estimated_pages",
        )
        .eq("user_book_id", id)
        .order("id")
        .range(from, to),
    ),
    supabase
      .from("chapter_boundaries")
      .select("id,chapter_number,chapter_label,start_page,end_page")
      .eq("user_book_id", id)
      .order("chapter_number"),
    editable
      ? supabase.from("book_private_notes").select("note").eq("book_id", id).maybeSingle()
      : { data: null },
  ]);
  if (chapters.error) throw new Error(chapters.error.message);
  if (editable && "error" in privateNote && privateNote.error)
    throw new Error(privateNote.error.message);

  return {
    book: { ...book, notes: privateNote.data?.note ?? "" },
    editable,
    sessions,
    chapters: chapters.data ?? [],
  };
}
