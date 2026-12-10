"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { planSessionLog, type SessionLogInput } from "@/lib/session-log";
import { fetchAllRows } from "@/data/fetch-all";
import { LOG_SESSION_COLUMNS } from "@/data/log";
import { clientToday } from "@/utils/client-date";
import { requireUser } from "@/utils/supabase/server";

export type LogActionState = { error?: string; message?: string };

const FIELDS: (keyof SessionLogInput)[] = [
  "date",
  "minutes",
  "mode",
  "method",
  "pass",
  "startTime",
  "endingPage",
  "startingPage",
  "audioStart",
  "audioEnd",
  "startingPercent",
  "endingPercent",
  "notes",
];

/** Fields that hold a session's progress; they belong to the edition it was logged in. */
const PROGRESS_FIELDS = [
  "log_type",
  "start_page",
  "end_page",
  "pages_read",
  "audio_start_minute",
  "audio_end_minute",
  "progress_start_percent",
  "progress_end_percent",
] as const;

function refreshSessionViews(bookId: string) {
  revalidatePath("/log");
  revalidatePath(`/books/${bookId}`);
  revalidatePath("/library");
  revalidatePath("/insights");
}

/**
 * Save a new reading session, or an edit of one (sessionId). Planned on the
 * server from fresh rows (legacy saveLog rules); the database function then
 * re-checks it against the book version the form was opened with.
 */
export async function saveSession(
  _prev: LogActionState,
  formData: FormData,
): Promise<LogActionState> {
  const bookId = z.guid().safeParse(formData.get("bookId"));
  const sessionId = String(formData.get("sessionId") ?? "");
  if (sessionId && !z.guid().safeParse(sessionId).success)
    return { error: "Unknown reading session." };
  if (!bookId.success) return { error: "Choose a book first." };
  const { supabase, claims } = await requireUser();
  const userId = claims.sub;

  const { data: book } = await supabase
    .from("library_books")
    .select("*")
    .eq("id", bookId.data)
    .eq("user_id", userId)
    .maybeSingle();
  if (!book) return { error: "Choose one of your own books." };
  if (sessionId && formData.get("bookVersion") !== book.updated_at)
    return { error: "The book or its sessions changed. Reload before saving this edit." };

  const sessions = await fetchAllRows((from, to) =>
    supabase
      .from("reading_sessions")
      .select(LOG_SESSION_COLUMNS)
      .eq("user_book_id", book.id)
      .eq("user_id", userId)
      .order("id")
      .range(from, to),
  );

  const input = Object.fromEntries(
    FIELDS.map((k) => [k, String(formData.get(k) ?? "").trim()]),
  ) as SessionLogInput;
  const editing = sessionId ? sessions.find((s) => s.id === sessionId) : undefined;
  if (sessionId && !editing) return { error: "This session is no longer available." };
  const plan = planSessionLog(book, sessions, input, {
    today: clientToday(formData.get("today")),
    editing,
  });
  if ("error" in plan) return { error: plan.error };

  if (editing) {
    // A session logged in a previous edition keeps that edition's progress.
    if (
      editing.edition_id !== book.edition_id &&
      PROGRESS_FIELDS.some((field) => (plan.session[field] ?? null) !== (editing[field] ?? null))
    )
      return {
        error:
          "This session was logged in a previous edition. You can change its date, time, minutes and notes, but not its progress.",
      };
    const { data, error } = await supabase.rpc("edit_reading_session", {
      p_session_id: editing.id,
      p_expected_updated_at: book.updated_at,
      p_session: plan.session,
      // The generated type marks every argument required; SQL accepts NULL here.
      p_checkpoint_page: plan.checkpointPage as number,
    });
    if (error?.code === "40001" || error?.code === "22023") return { error: error.message };
    if (error || !data) return { error: "Could not update the session." };
    refreshSessionViews(book.id);
    return { message: "Reading session updated." };
  }

  // One transaction: the session, the book's progress and its checkpoint. It is
  // refused if the book changed since `book` was read (another tab, say).
  const { data: saved, error } = await supabase.rpc("save_reading_session", {
    p_book_id: book.id,
    p_expected_updated_at: book.updated_at,
    p_session: plan.session,
    p_current_page: plan.book.current_page,
    p_status: plan.book.status,
    // The generated type marks every argument required; SQL accepts NULL here.
    p_started_on: plan.book.started_on as string,
  });
  if (error?.code === "40001")
    return { error: "This book changed in another tab. Reload and log the session again." };
  if (error?.code === "22023") return { error: error.message };
  if (error || !saved) return { error: "Could not save the session." };
  refreshSessionViews(book.id);
  return { message: plan.summary };
}

export async function deleteSession(sessionId: string): Promise<LogActionState> {
  if (!z.guid().safeParse(sessionId).success) return { error: "Unknown session." };
  const { supabase } = await requireUser();
  // Also puts the book's page back if this session set it (reading_progress_checkpoints).
  const { data: bookId, error } = await supabase.rpc("delete_reading_session", {
    p_session_id: sessionId,
  });
  if (error || !bookId) return { error: "Could not delete the session." };
  revalidatePath("/log");
  revalidatePath(`/books/${bookId}`);
  revalidatePath("/library");
  return { message: "Reading session deleted." };
}
