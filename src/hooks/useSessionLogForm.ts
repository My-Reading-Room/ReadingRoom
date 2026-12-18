"use client";

import { useState } from "react";

import { currentReadNumber, readNumberForDate, readingPasses } from "@/lib/reading-history";
import type { SessionLogInput } from "@/lib/session-log";
import { pagesFromEndingPage, sessionPageStart } from "@/lib/session-page-progress";
import {
  estimatePercentPages,
  percentNeighbors,
  PERCENT_INPUT,
} from "@/lib/session-percent-progress";
import type { BookInput, SessionInput } from "@/lib/types";

export const START_SOURCE_LABELS: Record<string, string> = {
  book: "Book details · Current page",
  "previous-session": "Previous logged ending page",
  "pass-start": "Start of this reading pass",
  manual: "Manually corrected starting page",
  unknown: "Not known from older reading sessions",
};

const blank = (date: string): SessionLogInput => ({
  date,
  minutes: "",
  mode: "reading",
  method: "pages",
  pass: "auto",
  startTime: "",
  endingPage: "",
  startingPage: "",
  audioStart: "",
  audioEnd: "",
  startingPercent: "",
  endingPercent: "",
  notes: "",
});

/** Form values for a session being edited. */
function editValues(session: SessionInput & { notes?: string }, date: string): SessionLogInput {
  return {
    date: session.session_date || date,
    minutes: String(session.duration_minutes ?? ""),
    mode: session.activity_mode || "reading",
    method: session.log_type || "pages",
    pass: String(session.read_number || 1),
    startTime: session.start_local_time?.slice(0, 5) ?? "",
    startingPage: String(session.start_page ?? ""),
    endingPage: String(session.end_page ?? ""),
    audioStart: String(session.audio_start_minute ?? ""),
    audioEnd: String(session.audio_end_minute ?? ""),
    startingPercent: String(session.progress_start_percent ?? ""),
    endingPercent: String(session.progress_end_percent ?? ""),
    notes: session.notes ?? "",
  };
}

/**
 * Log Reading form state plus a live preview computed with the same functions
 * the server uses (the server recomputes everything when saving).
 */
export function useSessionLogForm(
  book: (BookInput & { id: string }) | null,
  sessions: SessionInput[],
  date: string,
  editing?: (SessionInput & { notes?: string }) | null,
) {
  const [values, setValues] = useState<SessionLogInput>(() =>
    editing ? editValues(editing, date) : blank(date),
  );
  const set = <K extends keyof SessionLogInput>(key: K, value: SessionLogInput[K]) =>
    setValues((v) => ({ ...v, [key]: value }));
  const reset = (keep: Partial<SessionLogInput> = {}) =>
    setValues({ ...blank(values.date), ...keep });

  // Mirrors planSessionLog: a never-started book begins pass 1 on this date.
  const entryDate = values.date;
  const started =
    book && !readingPasses(book).length
      ? { ...book, status: "reading", started_on: entryDate }
      : book;
  const passes = started ? readingPasses(started) : [];
  const pass = started
    ? values.pass === "auto"
      ? readNumberForDate(started, entryDate)
      : Number(values.pass)
    : 1;
  const context = started
    ? sessionPageStart(started, sessions, {
        date: entryDate,
        readNumber: pass,
        currentPass: currentReadNumber(started),
        editing: editing ?? undefined,
      })
    : null;
  const manualStart = values.startingPage !== "";
  const startPage = manualStart ? Number(values.startingPage) : (context?.startPage ?? null);
  const pagePreview =
    book && values.endingPage !== ""
      ? pagesFromEndingPage(
          startPage,
          values.endingPage,
          book.page_count,
          editing ? null : (context?.nextStartPage ?? null),
        )
      : null;

  // An edited percentage log keeps the edition (and page count) it was logged in.
  const percentSession = editing?.log_type === "percent" ? editing : null;
  const previousPercent =
    book && values.method === "percent"
      ? percentNeighbors(sessions, {
          bookId: book.id,
          date: entryDate,
          pass,
          editionId: percentSession?.edition_id ?? book.edition_id,
          editing: editing ?? undefined,
        }).previous
      : null;
  const percentStart = values.startingPercent || previousPercent?.toString() || "";
  const estimate =
    PERCENT_INPUT.test(percentStart) &&
    values.endingPercent &&
    PERCENT_INPUT.test(values.endingPercent)
      ? estimatePercentPages(
          Number(percentStart),
          Number(values.endingPercent),
          percentSession ? percentSession.progress_edition_page_count : book?.page_count,
        )
      : null;

  return {
    values,
    set,
    reset,
    passes,
    pass,
    context,
    startPage,
    startSource: manualStart ? "manual" : (context?.source ?? "unknown"),
    pagePreview,
    previousPercent,
    estimate,
  };
}
