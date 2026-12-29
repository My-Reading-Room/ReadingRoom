"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { parseReview } from "@/lib/book-review";
import { planFinishBook } from "@/lib/finish-book";
import { planSessionLog, type SessionLogInput } from "@/lib/session-log";
import { fetchAllRows } from "@/data/fetch-all";
import { LOG_SESSION_COLUMNS } from "@/data/log";
import { clientToday } from "@/utils/client-date";
import { requireUser } from "@/utils/supabase/server";
import { revalidateShelf } from "@/utils/revalidate-shelf";

const QUEUED_CONFLICT =
  "This book changed after the log was saved offline. Check its progress, then apply the log.";

export type LogActionState = {
  error?: string;
  message?: string;
  /** An offline log that needs review because the book changed since it was queued. */
  conflict?: boolean;
  /** The book's version after a successful save, so a queue can chain its own saves. */
  bookVersion?: string;
};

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
  revalidatePath("/log/history");
  revalidatePath(`/books/${bookId}`);
  revalidatePath("/library");
  revalidateShelf();
  revalidatePath("/insights");
}

/**
 * Save a new reading session, an edit of one (sessionId), or a session that
 * finishes the book (finishBook). A new session carries an operation id, so a
 * retry after a lost response, or a sync from the offline queue, saves it once.
 * Always planned on the server from fresh rows (legacy saveLog rules); the
 * database functions then re-check it against the book version.
 */
export async function saveSession(
  _prev: LogActionState,
  formData: FormData,
): Promise<LogActionState> {
  const bookId = z.guid().safeParse(formData.get("bookId"));
  const sessionId = String(formData.get("sessionId") ?? "");
  const operation = String(formData.get("operation") ?? "");
  const finishing = formData.get("finishBook") === "on";
  // Replayed from this device's offline queue (queuedAt is set only there).
  const queued = Boolean(operation && formData.get("queuedAt"));
  if (sessionId && !z.guid().safeParse(sessionId).success)
    return { error: "Unknown reading session." };
  if (!bookId.success) return { error: "Choose a book first." };
  if (sessionId && (finishing || operation))
    return { error: "Finish a book or sync an offline log from a new session, not an edit." };
  if (finishing && operation)
    return { error: "Finishing a book needs a connection; it can't be queued offline." };
  const { supabase, claims } = await requireUser();
  const userId = claims.sub;

  if (operation) {
    if (!z.guid().safeParse(operation).success || formData.get("queueOwner") !== userId)
      return { error: "This pending log belongs to another account and can't be synced here." };
    // Already synced (say, the response was lost): report success, don't re-plan.
    const { data: receipt, error } = await supabase
      .from("offline_session_receipts")
      .select("book_id")
      .eq("operation_id", operation)
      .maybeSingle();
    if (error) return { error: "Could not check this pending log. Try again." };
    if (receipt)
      return receipt.book_id === bookId.data
        ? { message: "Reading session synced." }
        : { error: "This pending log refers to a different book." };
  }

  const { data: book } = await supabase
    .from("library_books")
    .select("*")
    .eq("id", bookId.data)
    .eq("user_id", userId)
    .maybeSingle();
  if (!book) return { error: "Choose one of your own books." };
  if ((sessionId || queued || finishing) && formData.get("bookVersion") !== book.updated_at)
    return queued
      ? { error: QUEUED_CONFLICT, conflict: true }
      : { error: "The book or its sessions changed. Reload before saving." };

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
  const args = {
    p_book_id: book.id,
    p_expected_updated_at: book.updated_at,
    p_session: plan.session,
    p_current_page: plan.book.current_page,
    p_status: plan.book.status,
    // The generated types mark every argument required; SQL accepts NULL here.
    p_started_on: plan.book.started_on as string,
  };

  if (finishing) {
    const finish = planFinishBook(
      book,
      sessions,
      plan,
      {
        finishedZone: String(formData.get("finishedZone") ?? ""),
        rating: String(formData.get("finishRating") ?? ""),
      },
      clientToday(formData.get("today")),
    );
    if ("error" in finish) return { error: finish.error };
    const review = parseReview(
      {
        body: formData.get("finishReview"),
        visibility: formData.get("finishVisibility"),
        spoiler: formData.get("finishSpoiler"),
      },
      { optional: true },
    );
    if ("error" in review) return { error: review.error };
    const { data: saved, error } = await supabase.rpc("finish_reading_session", {
      ...args,
      p_finished_on: finish.date,
      p_finished_local_time: finish.time as string,
      p_finished_time_zone: finish.zone as string,
      p_rating: finish.rating as number,
      p_review_body: review.review?.body as string,
      p_review_visibility: review.review?.visibility as string,
      p_review_spoiler: review.review?.spoiler as boolean,
    });
    if (error?.code === "40001")
      return { error: "This book changed in another tab. Reload before finishing it." };
    if (error?.code === "22023") return { error: error.message };
    if (error || !saved) return { error: "Could not finish the book. Nothing was saved." };
    refreshSessionViews(book.id);
    if (review.review) revalidatePath("/friends", "layout");
    return {
      message: `Finished ${book.title} on ${finish.date}! Reading session${review.review ? " and review" : ""} saved.`,
    };
  }

  const { data: saved, error } = operation
    ? await supabase.rpc("sync_reading_session", { ...args, p_operation: operation })
    : await supabase.rpc("save_reading_session", args);
  if (error?.code === "40001")
    return queued
      ? { error: QUEUED_CONFLICT, conflict: true }
      : { error: "This book changed in another tab. Reload and log the session again." };
  if (error?.code === "22023") return { error: error.message };
  if (error || !saved) return { error: "Could not save the session." };
  refreshSessionViews(book.id);
  const { data: after } = await supabase
    .from("user_books")
    .select("updated_at")
    .eq("id", book.id)
    .maybeSingle();
  return {
    message: queued ? "Reading session synced." : plan.summary,
    bookVersion: after?.updated_at,
  };
}

export async function deleteSession(sessionId: string): Promise<LogActionState> {
  if (!z.guid().safeParse(sessionId).success) return { error: "Unknown session." };
  const { supabase } = await requireUser();
  // Also puts the book's page back if this session set it (reading_progress_checkpoints).
  const { data: bookId, error } = await supabase.rpc("delete_reading_session", {
    p_session_id: sessionId,
  });
  if (error || !bookId) return { error: "Could not delete the session." };
  refreshSessionViews(bookId);
  return { message: "Reading session deleted." };
}
