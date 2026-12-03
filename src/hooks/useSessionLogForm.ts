"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { currentReadNumber, readNumberForDate, readingPasses } from "@/lib/reading-history";
import { chapterRangePages, type ChapterBound, type SessionLogInput } from "@/lib/session-log";
import {
  estimatePercentPages,
  percentNeighbors,
  PERCENT_INPUT,
} from "@/lib/session-percent-progress";
import { pagesFromEndingPage, sessionPageStart } from "@/lib/session-page-progress";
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
  chapterFrom: "",
  chapterTo: "",
  audioStart: "",
  audioEnd: "",
  startingPercent: "",
  endingPercent: "",
});

const noSubscription = () => () => {};
const emptySnapshot = () => "";
const readDraft = (key: string) => {
  try {
    return sessionStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
};

function editValues(session: SessionInput, date: string): SessionLogInput {
  return {
    date: session.session_date || date,
    minutes: String(session.duration_minutes ?? ""),
    mode: session.activity_mode || "reading",
    method: session.log_type || "pages",
    pass: String(session.read_number || 1),
    startTime: session.start_local_time?.slice(0, 5) ?? "",
    startingPage: String(session.start_page ?? ""),
    endingPage: String(session.end_page ?? ""),
    chapterFrom: String(session.chapter_from ?? ""),
    chapterTo: String(session.chapter_to ?? ""),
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
  chapters: ChapterBound[],
  date: string,
  editing?: SessionInput | null,
  draftKey?: string,
) {
  const snapshot = useSyncExternalStore(
    noSubscription,
    () => (draftKey ? readDraft(draftKey) : ""),
    emptySnapshot,
  );
  const initial = useMemo(() => {
    const defaults = editing ? editValues(editing, date) : blank(date);
    if (snapshot) {
      try {
        return { ...defaults, ...JSON.parse(snapshot) } as SessionLogInput;
      } catch {
        return defaults;
      }
    }
    return defaults;
  }, [date, editing, snapshot]);
  const [editedValues, setValues] = useState<SessionLogInput | null>(null);
  const values = editedValues ?? initial;
  const set = <K extends keyof SessionLogInput>(key: K, value: SessionLogInput[K]) =>
    setValues((current) => ({ ...(current ?? values), [key]: value }));
  const reset = (keep: Partial<SessionLogInput> = {}) =>
    setValues({ ...blank(values.date), ...keep });
  useEffect(() => {
    if (!draftKey || !editedValues) return;
    try {
      sessionStorage.setItem(draftKey, JSON.stringify(editedValues));
    } catch {
      /* Editing remains available without storage. */
    }
  }, [draftKey, editedValues]);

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
    ? sessionPageStart(started, editing ? sessions.filter((s) => s.id !== editing.id) : sessions, {
        date: entryDate,
        editing: editing ?? undefined,
        readNumber: pass,
        currentPass: currentReadNumber(started),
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
          context?.nextStartPage ?? null,
        )
      : null;
  const sorted = [...chapters].sort((a, b) => a.chapter_number - b.chapter_number);
  const from = Number(values.chapterFrom || sorted[0]?.chapter_number);
  const to = Number(values.chapterTo || sorted[0]?.chapter_number);
  const chapterPages = chapterRangePages(chapters, from, to);

  const percentSession = editing?.log_type === "percent" ? editing : null;
  const previousPercent =
    book && values.method === "percent"
      ? percentNeighbors(sessions, {
          bookId: book.id,
          date: entryDate,
          pass,
          revision: percentSession?.progress_edition_revision ?? book.progress_edition_revision,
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
    previousPercent,
    estimate,
    values,
    set,
    reset,
    passes,
    pass,
    context,
    startPage,
    startSource: manualStart ? "manual" : (context?.source ?? "unknown"),
    pagePreview,
    chapterPages,
  };
}
