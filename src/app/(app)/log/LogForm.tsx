"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { useActionForm } from "@/hooks/useActionForm";
import { useOfflineReadingQueue } from "@/hooks/useOfflineReadingQueue";
import { useReadingClock } from "@/hooks/useReadingClock";
import { START_SOURCE_LABELS, useSessionLogForm } from "@/hooks/useSessionLogForm";
import { BookCover } from "@/components/BookCover";
import { formatDate, statusText } from "@/lib/book-display";
import { REVIEW_MAX, REVIEW_VISIBILITY_LABELS } from "@/lib/book-review";
import { sessionBookChoices } from "@/lib/session-book-picker";
import { suggestedCompletedStart } from "@/lib/session-completion-time";
import { suggestedLocalSessionTime } from "@/lib/session-start-suggestion";
import type { EditingSession, LogBook, LogSession } from "@/data/log";

import type { LogActionState } from "./actions";
import { OfflineReadingQueue } from "./OfflineReadingQueue";

type Props = {
  userId: string;
  books: LogBook[];
  selected: LogBook | null;
  bookSessions: LogSession[];
  date: string;
  today: string;
  /** A logged session to edit instead of logging a new one. */
  editing?: EditingSession | null;
};

export function LogForm({ userId, books, selected, bookSessions, date, today, editing }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [scope, setScope] = useState<"reading" | "all">(
    selected && selected.status !== "reading" ? "all" : "reading",
  );
  const [query, setQuery] = useState("");
  const [startOverride, setStartOverride] = useState(Boolean(editing));
  const clock = useReadingClock(userId);
  const form = useSessionLogForm(selected, bookSessions, date, editing);
  const offline = useOfflineReadingQueue(userId);
  const save = useActionForm<LogActionState>(offline.submit, {});
  const { values, set } = form;
  const [finishBook, setFinishBook] = useState(false);
  const canFinish =
    !editing && !!selected && (selected.status === "reading" || selected.status === "tbr");

  const choices = useMemo(() => {
    const list = sessionBookChoices(books, scope, query);
    // Keep the selected book listed even if a search or shelf filter hides it.
    return selected && !list.some((b) => b.id === selected.id) ? [selected, ...list] : list;
  }, [books, scope, query, selected]);

  const navigate = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    router.replace(`${pathname}?${next}`, { scroll: false });
  };

  // Suggest a start time for today's logs only; backdated times are never
  // guessed. The suggestion shows until the reader types their own time.
  const [timeTouched, setTimeTouched] = useState(Boolean(editing));
  const suggestedTime = suggestedLocalSessionTime({
    date,
    clockStartedAtMs: clock.firstStartedAtMs,
  });
  // Finishing today without the stopwatch: the session likely just ended, so
  // suggest it began that many minutes ago (making the finish time "now").
  const justEnded =
    finishBook && !clock.firstStartedAtMs
      ? suggestedCompletedStart({ date, today, minutes: Number(values.minutes) })
      : "";
  const startTime = timeTouched ? values.startTime : justEnded || suggestedTime;

  // After a successful save: clear the entry and the stopwatch, keep mode and
  // method. (Adjusting state when a value changes, during render.)
  const { message } = save.state;
  const [handledMessage, setHandledMessage] = useState(message);
  if (message !== handledMessage) {
    setHandledMessage(message);
    if (message && editing) {
      navigate({ edit: "", updated: "1" });
    } else if (message) {
      form.reset({ mode: values.mode, method: values.method });
      setTimeTouched(false);
      setFinishBook(false);
    }
  }
  // The stopwatch lives in device storage (an external system): reset it in an effect.
  const resetClock = clock.reset;
  useEffect(() => {
    if (message && !editing) resetClock();
  }, [message, editing, resetClock]);

  const audio = values.mode !== "reading";
  const pagesWord = values.mode === "audiobook" ? "page-equivalents" : "pages";
  const [more, setMore] = useState(Boolean(editing) || date !== today);
  // The design's three choices; Both is the existing Read + Listen mode.
  const MODES = [
    ["reading", "Reading"],
    ["audiobook", "Audiobook"],
    ["read_listen", "Both"],
  ] as const;
  const METHODS: [string, string][] = [
    ["pages", "By page"],
    ["percent", "By percent"],
    ["time_only", "Time only"],
    // Audio position is a fourth choice only when listening (guide: logging checklist).
    ...(audio ? [["audio_position", "Audio position"] as [string, string]] : []),
  ];
  const readingNow = books.filter((b) => b.status === "reading").slice(0, 4);
  const passLabel = form.pass === 1 ? "first read" : `reread ${form.pass - 1}`;
  const moreSummary = `${date === today ? "Today" : formatDate(editing ? values.date : date)}${
    startTime ? ` at ${clockTime(startTime)}` : ""
  }, ${passLabel}`;

  // One plain sentence about what this entry will record.
  let result: { text: string; bad?: boolean } | null = null;
  if (selected && values.method === "pages" && form.pagePreview) {
    result = form.pagePreview.error
      ? { text: form.pagePreview.error, bad: true }
      : {
          text: `${form.pagePreview.pages} ${pagesWord}, from ${form.startPage} to ${values.endingPage}`,
        };
  } else if (selected && values.method === "percent") {
    result =
      form.estimate == null
        ? {
            text: selected.page_count
              ? "Enter both percentages to estimate pages."
              : "Add the edition's page count to estimate pages.",
          }
        : { text: `About ${form.estimate} pages, estimated from the percentage` };
  } else if (selected && values.method === "time_only") {
    result = {
      text: `Minutes only. Your page stays at ${selected.current_page ?? 0}.`,
    };
  } else if (selected && values.method === "audio_position") {
    result = { text: "Audiobook position only; no page estimate." };
  }

  return (
    <section
      className="log-card"
      aria-label={editing ? "Edit this session" : "New reading session"}
    >
      {books.length === 0 ? (
        <div className="notice warn">
          Add a book to your library before logging reading.{" "}
          <Link href="/library/add?from=log">Add a book</Link>
        </div>
      ) : (
        <form onSubmit={save.onSubmit} className="log-form">
          <input type="hidden" name="bookId" value={selected?.id ?? ""} />
          {selected && <input type="hidden" name="bookVersion" value={selected.updated_at} />}
          {editing && <input type="hidden" name="sessionId" value={editing.id} />}
          {finishBook && canFinish && <input type="hidden" name="finishBook" value="on" />}
          <input type="hidden" name="today" value={today} />
          {Object.entries({ ...values, startTime }).map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}

          <fieldset className="log-books">
            <legend className="sr-only">Book</legend>
            {editing ? (
              selected && <BookChoice book={selected} on />
            ) : (
              <>
                {readingNow.map((b) => (
                  <BookChoice
                    key={b.id}
                    book={b}
                    on={selected?.id === b.id}
                    onPick={() => navigate({ book: b.id, updated: "" })}
                  />
                ))}
                {selected && !readingNow.some((b) => b.id === selected.id) && (
                  <BookChoice book={selected} on />
                )}
              </>
            )}
          </fieldset>
          {!editing && (
            <div className="log-book-tools">
              <button
                type="button"
                className="btn-link"
                aria-expanded={scope === "all"}
                onClick={() => setScope(scope === "all" ? "reading" : "all")}
              >
                {scope === "all" ? "Only books I am reading" : "A different book"}
              </button>
              <Link className="btn-link" href="/library/add?from=log">
                Add a new book
              </Link>
            </div>
          )}
          {scope === "all" && !editing && (
            <div className="formfield log-book-search">
              <label htmlFor="log-book-query">Find a book in your library</label>
              <input
                id="log-book-query"
                className="input"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Title or author"
              />
              <label htmlFor="log-book" className="sr-only">
                Book
              </label>
              <select
                id="log-book"
                className="select"
                value={selected?.id ?? ""}
                onChange={(e) => navigate({ book: e.target.value, updated: "" })}
              >
                {!selected && <option value="">Choose a book…</option>}
                {choices.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title} · {statusText(b.status)}
                  </option>
                ))}
              </select>
              <p className="log-help">
                Pick a past book to backdate a session. Logging a want-to-read book moves it to
                Reading.
              </p>
            </div>
          )}

          {selected && (
            <>
              <div className="log-toggle" role="group" aria-label="How you read">
                {MODES.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={values.mode === id}
                    onClick={() => {
                      set("mode", id);
                      if (id === "reading" && values.method === "audio_position")
                        set("method", "pages");
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="log-fields">
                <div className="formfield">
                  <label htmlFor="log-minutes">Minutes</label>
                  <input
                    className="input"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={1440}
                    step={1}
                    id="log-minutes"
                    value={values.minutes}
                    onChange={(e) => set("minutes", e.target.value)}
                  />
                  {clock.hasTime && (
                    <button
                      type="button"
                      className="btn-link log-use-clock"
                      onClick={() => set("minutes", String(clock.stopAndUse() || ""))}
                    >
                      Use the stopwatch: {clock.display}
                    </button>
                  )}
                </div>
                {values.method === "pages" && (
                  <div className="formfield">
                    <label htmlFor="log-ending-page">
                      {values.mode === "audiobook" ? "Print page you reached" : "Stopped on page"}
                    </label>
                    <input
                      className="input"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      step={1}
                      id="log-ending-page"
                      max={selected.page_count ?? undefined}
                      value={values.endingPage}
                      placeholder={`e.g. ${Number(form.startPage ?? 0) + 25}`}
                      onChange={(e) => set("endingPage", e.target.value)}
                    />
                  </div>
                )}
                {values.method === "percent" && (
                  <>
                    <div className="formfield">
                      <label htmlFor="log-start-percent">Started at percent</label>
                      <input
                        className="input"
                        id="log-start-percent"
                        inputMode="decimal"
                        value={values.startingPercent}
                        placeholder={
                          form.previousPercent == null ? "e.g. 12.5" : String(form.previousPercent)
                        }
                        onChange={(e) => set("startingPercent", e.target.value)}
                      />
                    </div>
                    <div className="formfield">
                      <label htmlFor="log-end-percent">Stopped at percent</label>
                      <input
                        className="input"
                        id="log-end-percent"
                        inputMode="decimal"
                        value={values.endingPercent}
                        onChange={(e) => set("endingPercent", e.target.value)}
                      />
                    </div>
                  </>
                )}
                {values.method === "audio_position" && (
                  <>
                    <div className="formfield">
                      <label htmlFor="log-audio-start">Started at minute</label>
                      <input
                        className="input"
                        id="log-audio-start"
                        type="number"
                        min={0}
                        step={1}
                        value={values.audioStart}
                        onChange={(e) => set("audioStart", e.target.value)}
                      />
                    </div>
                    <div className="formfield">
                      <label htmlFor="log-audio-end">Stopped at minute</label>
                      <input
                        className="input"
                        id="log-audio-end"
                        type="number"
                        min={1}
                        step={1}
                        value={values.audioEnd}
                        onChange={(e) => set("audioEnd", e.target.value)}
                      />
                    </div>
                  </>
                )}
              </div>

              {result && (
                <p className={result.bad ? "log-result is-bad" : "log-result"} role="status">
                  {result.text}
                </p>
              )}
              {values.method === "percent" && (
                <p className="log-help">
                  {form.previousPercent == null
                    ? "No earlier percentage for this edition and reading."
                    : `Continues from your last log at ${form.previousPercent}%.`}{" "}
                  Estimated pages are kept apart from pages you count.
                </p>
              )}
              {values.method === "pages" && (
                <div className="log-start">
                  <p className="log-help">
                    Starting from{" "}
                    <strong>
                      {form.startPage == null ? "an unknown page" : `page ${form.startPage}`}
                    </strong>{" "}
                    · {START_SOURCE_LABELS[form.startSource]}
                    {selected.page_count ? ` · ${selected.page_count} pages in all` : ""}
                  </p>
                  {form.context?.startPage != null && (
                    <button
                      type="button"
                      className="btn-link"
                      aria-expanded={startOverride}
                      onClick={() => setStartOverride((o) => !o)}
                    >
                      {startOverride ? "Keep the starting page" : "Correct the starting page"}
                    </button>
                  )}
                  {(startOverride || form.context?.startPage == null) && (
                    <div className="formfield">
                      <label htmlFor="log-starting-page">Page before this session</label>
                      <input
                        className="input"
                        type="number"
                        min={0}
                        step={1}
                        id="log-starting-page"
                        value={values.startingPage}
                        placeholder="Needed for older sessions"
                        onChange={(e) => set("startingPage", e.target.value)}
                      />
                    </div>
                  )}
                  {form.context?.hasLaterSessions && (
                    <p className="log-help">
                      Backdated entry: later sessions are not recalculated.{" "}
                      {form.context.laterSessionHasUnknownStart
                        ? "The next older log has no saved starting page; check for overlap."
                        : "The page cannot go past where the next session starts."}
                    </p>
                  )}
                </div>
              )}

              <div className="log-toggle" role="group" aria-label="Track progress">
                {METHODS.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={values.method === id}
                    onClick={() => set("method", id)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="log-more">
                <button
                  type="button"
                  className="log-more-toggle"
                  aria-expanded={more}
                  aria-controls="log-more-fields"
                  onClick={() => setMore((m) => !m)}
                >
                  <span>
                    <strong>{moreSummary}</strong>
                    <span>Date, start time, reading pass, notes</span>
                  </span>
                  <span className="log-more-label">{more ? "Hide" : "Edit"}</span>
                </button>
                <div id="log-more-fields" className="log-more-fields" hidden={!more}>
                  <div className="formfield">
                    <label htmlFor="log-date">Date</label>
                    <input
                      type="date"
                      className="input"
                      id="log-date"
                      value={editing ? values.date : date}
                      max={today}
                      onChange={(e) =>
                        e.target.value &&
                        (editing
                          ? set("date", e.target.value)
                          : navigate({ date: e.target.value, updated: "" }))
                      }
                    />
                  </div>
                  <div className="formfield">
                    <label htmlFor="log-start-time">Started at</label>
                    <input
                      type="time"
                      className="input"
                      id="log-start-time"
                      value={startTime}
                      onChange={(e) => {
                        setTimeTouched(true);
                        set("startTime", e.target.value);
                      }}
                    />
                    <p className="log-help">
                      {date === today
                        ? "Suggested from your device's clock."
                        : "Older times are never guessed."}{" "}
                      Leave it empty if you do not know.
                    </p>
                  </div>
                  <div className="formfield">
                    <label htmlFor="log-pass">Reading pass</label>
                    <select
                      id="log-pass"
                      className="select"
                      value={values.pass}
                      onChange={(e) => set("pass", e.target.value)}
                    >
                      <option value="auto">Choose for me: {passLabel}</option>
                      {form.passes.map((p) => (
                        <option key={p.number} value={p.number}>
                          {p.number === 1 ? "Original read" : `Reread ${p.number - 1}`} ·{" "}
                          {statusText(p.status)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="formfield">
                    <label htmlFor="log-notes">Notes, only visible to you</label>
                    <textarea
                      id="log-notes"
                      className="textarea"
                      maxLength={2000}
                      rows={2}
                      value={values.notes ?? ""}
                      onChange={(e) => set("notes", e.target.value)}
                    />
                  </div>
                </div>
              </div>
              {!editing && (
                <Link className="btn-link" href={`/log/timer?book=${selected.id}`}>
                  Time it with the stopwatch
                </Link>
              )}
            </>
          )}

          {selected && canFinish && (
            <div className="log-finish">
              <label className="log-check" htmlFor="log-finish-book">
                <input
                  type="checkbox"
                  id="log-finish-book"
                  checked={finishBook}
                  onChange={(e) => setFinishBook(e.target.checked)}
                />
                I finished this book
              </label>
              {finishBook && (
                <div className="log-finish-fields">
                  <p className="log-help">
                    Saves the session and marks this reading finished together.
                  </p>
                  <div className="formfield">
                    <label htmlFor="log-finish-rating">Your rating (optional)</label>
                    <select
                      id="log-finish-rating"
                      name="finishRating"
                      className="select"
                      defaultValue=""
                    >
                      <option value="">
                        {selected.rating ? `Keep ${selected.rating} of 5` : "No rating"}
                      </option>
                      {Array.from({ length: 20 }, (_, i) => (20 - i) / 4).map((r) => (
                        <option key={r} value={r}>
                          {r} of 5
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="formfield">
                    <label htmlFor="log-finish-review">Review (optional)</label>
                    <textarea
                      id="log-finish-review"
                      name="finishReview"
                      className="textarea"
                      rows={4}
                      maxLength={REVIEW_MAX}
                      placeholder="What did you think? Leave it empty to finish without one."
                    />
                  </div>
                  <div className="formfield">
                    <label htmlFor="log-finish-visibility">Who can see the review</label>
                    <select
                      id="log-finish-visibility"
                      name="finishVisibility"
                      className="select"
                      defaultValue="private"
                    >
                      {Object.entries(REVIEW_VISIBILITY_LABELS).map(([id, label]) => (
                        <option key={id} value={id}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <label className="log-check">
                    <input type="checkbox" name="finishSpoiler" /> It gives away the story
                  </label>
                  <p className="log-help">
                    A review here replaces any review you already wrote for this book.
                  </p>
                </div>
              )}
            </div>
          )}

          {save.state.error && (
            <div className="notice error" role="alert">
              {save.state.error}
            </div>
          )}
          {save.state.message && (
            <div className="notice" role="status">
              {save.state.message}
            </div>
          )}
          <button className="btn-paint log-save" type="submit" disabled={!selected || save.pending}>
            {save.pending
              ? "Saving…"
              : editing
                ? "Save changes"
                : finishBook && canFinish
                  ? "Save and finish book"
                  : "Save session"}
          </button>
          {editing && (
            <button type="button" className="btn-link" onClick={() => navigate({ edit: "" })}>
              Cancel editing
            </button>
          )}
        </form>
      )}
      <OfflineReadingQueue
        queue={offline}
        bookVersions={new Map(books.map((b) => [b.id, b.updated_at]))}
        titles={new Map(books.map((b) => [b.id, b.title]))}
      />
    </section>
  );
}

/** "20:40" → "8:40 pm". */
function clockTime(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

/** A book as a cover button with its page; pressed when it is the one being logged. */
function BookChoice({ book, on, onPick }: { book: LogBook; on: boolean; onPick?: () => void }) {
  return (
    <button
      type="button"
      className="log-book"
      aria-pressed={on}
      disabled={!onPick}
      onClick={onPick}
    >
      <span className="log-book-cover">
        <BookCover title={book.title} author={book.author} coverUrl={book.cover_url} />
      </span>
      <span className="log-book-text">
        <span className="log-book-title">{book.title}</span>
        <span className="log-book-page">Page {book.current_page ?? 0}</span>
      </span>
    </button>
  );
}
