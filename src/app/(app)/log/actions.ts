"use server";

import { chapterMethodAllowed } from "@/lib/legacy-chapter-policy";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { planSessionLog, type SessionLogInput } from "@/lib/session-log";
import { planFinishBook } from "@/lib/finish-book";
import { fetchAllRows } from "@/data/fetch-all";
import { LOG_SESSION_COLUMNS } from "@/data/log";
import { clientToday } from "@/utils/client-date";
import { requireUser } from "@/utils/supabase/server";

export type LogActionState = { error?: string; message?: string; conflict?: boolean };

const FIELDS: (keyof SessionLogInput)[] = [
  "date",
  "minutes",
  "mode",
  "method",
  "pass",
  "startTime",
  "endingPage",
  "startingPage",
  "chapterFrom",
  "chapterTo",
  "audioStart",
  "audioEnd",
  "startingPercent",
  "endingPercent",
  "notes",
];

/** Save one reading session. Planned on the server from fresh rows (legacy saveLog rules). */
export async function saveSession(
  _prev: LogActionState,
  formData: FormData,
): Promise<LogActionState> {
  const bookId = z.guid().safeParse(formData.get("bookId"));
  const sessionId = String(formData.get("sessionId") ?? "");
  const finishing = formData.get("finishBook") === "on";
  if (finishing && sessionId) return { error: "Finish a book from a new session, not an edit." };
  if (sessionId && !z.guid().safeParse(sessionId).success)
    return { error: "Unknown reading session." };
  if (!bookId.success) return { error: "Choose a book first." };
  const { supabase, claims } = await requireUser();
  const userId = claims.sub;
  const operation = String(formData.get("operation") ?? "");
  if (finishing && operation) return { error: "Finishing a book requires a live, single save; it cannot be queued offline." };
  if (operation) {
    if (
      sessionId ||
      !z.guid().safeParse(operation).success ||
      formData.get("queueOwner") !== userId
    )
      return { error: "This pending log belongs to a different account or cannot be synced." };
    const receipt = await supabase
      .from("offline_session_receipts")
      .select("book_id")
      .eq("user_id", userId)
      .eq("operation_id", operation)
      .maybeSingle();
    if (receipt.error) return { error: "Could not check the saved session. Try again." };
    if (receipt.data)
      return receipt.data.book_id === bookId.data
        ? { message: "Reading session synced." }
        : { error: "This queued operation refers to a different book." };
  }

  const { data: book } = await supabase
    .from("user_books")
    .select("*")
    .eq("id", bookId.data)
    .eq("user_id", userId)
    .maybeSingle();
  if (!book) return { error: "Choose one of your own books." };
  if ((sessionId || operation || finishing) && formData.get("bookVersion") !== book.updated_at) {
    return {
      error: "The book or its sessions changed. Review current progress before saving.",
      conflict: Boolean(operation),
    };
  }

  const [sessions, chapters] = await Promise.all([
    fetchAllRows((from, to) =>
      supabase
        .from("reading_sessions")
        .select(LOG_SESSION_COLUMNS)
        .eq("user_book_id", book.id)
        .eq("user_id", userId)
        .order("id")
        .range(from, to),
    ),
    supabase
      .from("chapter_boundaries")
      .select("chapter_number,start_page,end_page")
      .eq("user_book_id", book.id)
      .eq("user_id", userId)
      .then((r) => r.data ?? []),
  ]);

  const input = Object.fromEntries(
    FIELDS.map((k) => [k, String(formData.get(k) ?? "").trim()]),
  ) as SessionLogInput;
  const editing = sessionId ? sessions.find((session) => session.id === sessionId) : undefined;
  if (sessionId && !editing) return { error: "This session is no longer available." };
  if (!chapterMethodAllowed(input.method, editing ?? null, input.chapterFrom, input.chapterTo)) {
    return { error: "New chapter-based logging and chapter-range edits are no longer supported." };
  }
  if (!editing) input.notes = "";
  const plan = planSessionLog(book, sessions, chapters, input, {
    today: clientToday(formData.get("today")),
    editing,
  });
  if ("error" in plan) return { error: plan.error };

  if (finishing) {
    const completion = planFinishBook(book, sessions, plan, {
      finishedZone: String(formData.get("finishedZone") ?? ""),
      rating: String(formData.get("finishRating") ?? ""),
      review: String(formData.get("finishReview") ?? ""),
      visibility: String(formData.get("finishVisibility") ?? ""),
      spoiler: formData.get("finishSpoiler") === "on",
    }, clientToday(formData.get("today")));
    if (!completion.ok) return { error: completion.error };
    const { data: savedId, error } = await supabase.rpc("finish_reading_session", {
      p_book_id: book.id,
      p_expected_updated_at: book.updated_at,
      p_session: plan.session,
      p_current_page: plan.book.current_page,
      p_status: plan.book.status,
      p_started_on: plan.book.started_on,
      p_finished_on: completion.date,
      p_finished_local_time: completion.time,
      p_finished_time_zone: completion.zone,
      p_rating: completion.rating,
      p_review_body: completion.review,
      p_review_publish: completion.publishReview,
      p_review_spoiler: completion.spoiler,
    });
    if (error?.code === "40001") return { error: "This book changed. Refresh and review the session before finishing." };
    if (error?.code === "22023") return { error: error.message };
    if (error || !savedId) return { error: "Could not complete this book or save the session. Nothing was saved; check the Batch 04 database migration." };
    refreshSessionViews(book.id);
    return { message: `Book finished on ${completion.date}! Reading session saved${completion.review ? completion.publishReview ? "; review published to accepted friends." : "; review kept private." : "."}` };
  }

  if (editing) {
    const { data: archived, error: archiveError } = await supabase
      .from("reading_session_editions")
      .select("session_id")
      .eq("session_id", editing.id)
      .maybeSingle();
    if (archiveError) return { error: "Could not check the edition saved with this session." };
    // Percentage edits keep the original edition snapshot and validate against its own history.
    const positionalFields = [
      "log_type",
      "start_page",
      "end_page",
      "pages_read",
      "chapter_from",
      "chapter_to",
      "audio_start_minute",
      "audio_end_minute",
    ] as const;
    if (archived && positionalFields.some((field) => plan.session[field] !== editing[field])) {
      return {
        error:
          "This log uses a previous edition. You can edit date, time, duration and notes; its saved progress belongs to that edition.",
      };
    }
    const { data, error } = await supabase.rpc("edit_reading_session", {
      p_session_id: sessionId,
      p_expected_updated_at: book.updated_at,
      p_session: plan.session,
      p_checkpoint_page: plan.checkpointPage,
    });
    if (error?.code === "40001" || error?.code === "22023") return { error: error.message };
    if (!data || error) return { error: "Could not update the session." };
    refreshSessionViews(book.id);
    return { message: "Reading session updated." };
  }
  const args = {
    p_book_id: book.id,
    p_expected_updated_at: book.updated_at,
    p_session: plan.session,
    p_current_page: plan.book.current_page,
    p_started_on: plan.book.started_on,
    p_status: plan.book.status,
  };
  const { data: savedId, error } = operation
    ? await supabase.rpc("sync_reading_session", { ...args, p_operation: operation })
    : await supabase.rpc("save_reading_session", args);
  if (error?.code === "40001") {
    return {
      error: "The book or its sessions changed. Review current progress before saving.",
      conflict: Boolean(operation),
    };
  }
  if (error?.code === "22023") return { error: error.message };
  if (error || !savedId) return { error: "Could not save the session." };
  refreshSessionViews(book.id);
  return { message: plan.summary };
}

export async function deleteSession(sessionId: string): Promise<LogActionState> {
  if (!z.guid().safeParse(sessionId).success) return { error: "Unknown session." };
  const { supabase } = await requireUser();
  const { data: bookId, error } = await supabase.rpc("delete_reading_session", {
    p_session_id: sessionId,
  });
  if (error?.code === "22023") return { error: error.message };
  if (error?.code === "40001")
    return { error: "This reading session changed. Refresh and try deleting again." };
  if (error || !bookId) return { error: "Could not delete the session." };
  const { data: updatedBook } = await supabase.from("user_books")
    .select("current_page")
    .eq("id", bookId)
    .maybeSingle();
  refreshSessionViews(bookId);
  return { message: updatedBook
    ? `Reading session deleted. The book now shows page ${updatedBook.current_page}.`
    : "Reading session deleted. Refresh the book to verify progress." };
}

function refreshSessionViews(bookId: string) {
  for (const path of [
    "/log",
    "/log/history",
    `/books/${bookId}`,
    "/library",
    "/insights",
    "/friends",
    "/recaps",
    "/reader-tools",
  ]) {
    revalidatePath(path);
  }
}
