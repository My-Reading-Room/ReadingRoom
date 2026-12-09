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
];

/** Save one reading session. Planned on the server from fresh rows (legacy saveLog rules). */
export async function saveSession(
  _prev: LogActionState,
  formData: FormData,
): Promise<LogActionState> {
  const bookId = z.guid().safeParse(formData.get("bookId"));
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
  const plan = planSessionLog(book, sessions, input, {
    today: clientToday(formData.get("today")),
  });
  if ("error" in plan) return { error: plan.error };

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
  if (error || !saved) return { error: error?.message || "Could not save the session." };
  revalidatePath("/log");
  revalidatePath(`/books/${book.id}`);
  revalidatePath("/library");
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
