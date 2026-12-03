"use client";

import Link from "next/link";
import { Celebration } from "@/components/Celebration";
import { useOfflineReadingQueue } from "./OfflineReadingQueue";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { useActionForm } from "@/hooks/useActionForm";
import { useReadingClock } from "@/hooks/useReadingClock";
import { START_SOURCE_LABELS, useSessionLogForm } from "@/hooks/useSessionLogForm";
import { ACTIVITY_LABELS, statusText } from "@/lib/book-display";
import { sessionBookChoices } from "@/lib/session-book-picker";
import { suggestedLocalSessionTime } from "@/lib/session-start-suggestion";
import { suggestedCompletedStart } from "@/lib/session-completion-time";
import type { ChapterBound } from "@/lib/session-log";
import type { LogBook, LogSession } from "@/data/log";
import type { ReadingSession } from "@/lib/types";

import { type LogActionState } from "./actions";

type Props = {
  userId: string;
  books: LogBook[];
  selected: LogBook | null;
  bookSessions: LogSession[];
  chapters: (ChapterBound & { chapter_label: string | null })[];
  date: string;
  today: string;
  editing: ReadingSession | null;
};

export function LogForm({
  userId,
  books,
  selected,
  bookSessions,
  chapters,
  date,
  today,
  editing,
}: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [scope, setScope] = useState<"reading" | "all">(
    selected && selected.status !== "reading" ? "all" : "reading",
  );
  const [query, setQuery] = useState("");
  const [startOverride, setStartOverride] = useState(false);
  const [finishBook, setFinishBook] = useState(false);
  const [celebrateFinish, setCelebrateFinish] = useState(false);
  const [completedSaves, setCompletedSaves] = useState(0);
  const [finishZone, setFinishZone] = useState("");
  const clock = useReadingClock(userId);
  const [bookVersion] = useState(selected?.updated_at ?? "");
  const draftKey = editing ? `rr-session-edit:${userId}:${editing.id}:${bookVersion}` : undefined;
  const form = useSessionLogForm(selected, bookSessions, chapters, date, editing, draftKey);
  function discardDraft() {
    if (!draftKey) return;
    try {
      sessionStorage.removeItem(draftKey);
    } catch {
      /* Storage is optional. */
    }
  }
  const offline = useOfflineReadingQueue(userId, new Map(books.map((b) => [b.id, b.updated_at])));
  const save = useActionForm<LogActionState>(offline.submit, {});
  const { values, set } = form;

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
  const [timeTouched, setTimeTouched] = useState(false);
  const suggestedTime = suggestedLocalSessionTime({
    date,
    clockStartedAtMs: clock.firstStartedAtMs,
  });
  const completedStart = suggestedCompletedStart({ date, today, minutes: Number(values.minutes) });
  const startTime = editing || timeTouched ? values.startTime
    : finishBook && !clock.firstStartedAtMs ? completedStart
    : suggestedTime;
  useEffect(() => {
    setFinishZone(Intl.DateTimeFormat().resolvedOptions().timeZone || "");
  }, []);

  // After a successful save: clear the entry and the stopwatch, keep mode and
  // method. (Adjusting state when a value changes, during render.)
  const { message } = save.state;
  const [handledResult, setHandledResult] = useState(save.state);
  if (save.state !== handledResult) {
    setHandledResult(save.state);
    if (message && !editing) {
      if (message.startsWith("Book finished on ")) {
        setCelebrateFinish(true);
        setCompletedSaves(n => n + 1);
      }
      form.reset({ mode: values.mode, method: values.method });
      setFinishBook(false);
      setTimeTouched(false);
    }
  }
  // The stopwatch lives in device storage (an external system): reset it in an effect.
  const resetClock = clock.reset;
  useEffect(() => {
    if (save.state.message && !editing) resetClock();
  }, [editing, save.state, resetClock]);

  useEffect(() => {
    if (!message || !editing || !draftKey) return;
    try {
      sessionStorage.removeItem(draftKey);
    } catch {
      /* Storage is optional. */
    }
    const next = new URLSearchParams(params);
    next.delete("edit");
    next.set("book", editing.user_book_id);
    next.set("date", values.date);
    router.replace(`${pathname}?${next}`, { scroll: false });
  }, [draftKey, editing, message, params, pathname, router, values.date]);
  const cancel = new URLSearchParams(params);
  cancel.delete("edit");
  const cancelHref = cancel.size ? `${pathname}?${cancel}` : pathname;

  const audio = values.mode !== "reading";
  const pagesWord = values.mode === "audiobook" ? "page-equivalents" : "pages";

  return (
    <section className="card">
      <h2 className="section-title">{editing ? "Edit reading session" : "New reading session"}</h2>
      {editing && (
        <p className="tiny">
          You are editing the original session, not creating a new entry. Saved date, mode, time,
          reading pass, progress and private notes are retained unless changed.
        </p>
      )}
      {books.length === 0 ? (
        <div className="notice warn">
          Add a book to your library before logging reading.{" "}
          <Link href={`/library/add?from=log&date=${encodeURIComponent(date)}`} className="btn sm primary">
            + Add a book
          </Link>
        </div>
      ) : (
        <form onSubmit={save.onSubmit} className="log-form">
          <input type="hidden" name="bookId" value={selected?.id ?? ""} />
          <input type="hidden" name="today" value={today} />
          <input type="hidden" name="finishedZone" value={finishZone} />
          {!editing && (
            <input type="hidden" name="bookVersion" value={selected?.updated_at ?? ""} />
          )}
          {editing && (
            <>
              <input type="hidden" name="sessionId" value={editing.id} />
              <input type="hidden" name="bookVersion" value={bookVersion} />
            </>
          )}
          {Object.entries({ ...values, startTime }).map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}

          <div className="formgrid">
            {editing ? (
              <div className="formfield">
                <strong>{selected?.title}</strong>
              </div>
            ) : (
              <div className="formfield">
                <label htmlFor="log-book">Book</label>
                {scope === "all" && (
                  <input
                    className="input log-book-search"
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search all books by title or author…"
                    aria-label="Search books to log"
                  />
                )}
                <select
                  id="log-book"
                  className="select"
                  value={selected?.id ?? ""}
                  onChange={(e) => navigate({ book: e.target.value })}
                >
                  {!selected && <option value="">Choose a book…</option>}
                  {choices.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.title}
                      {scope === "all" ? ` · ${statusText(b.status)}` : ""}
                    </option>
                  ))}
                </select>
                <div className="log-book-tools">
                  <Link href={`/library/add?from=log&date=${encodeURIComponent(date)}`} className="btn sm primary">
                    + Add a book
                  </Link>
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => setScope(scope === "all" ? "reading" : "all")}
                  >
                    {scope === "all" ? "Back to currently reading" : "Choose another book"}
                  </button>
                </div>
                <p className="tiny">
                  {scope === "all"
                    ? "Searching your full library. Select a past book to backdate a session. Logging a TBR book moves it to Currently Reading."
                    : `Showing ${choices.length} currently reading book${choices.length === 1 ? "" : "s"}.`}
                </p>
              </div>
            )}
            <div className="formfield">
              <label htmlFor="log-date">Date</label>
              <input
                type="date"
                className="input"
                id="log-date"
                value={values.date}
                max={today}
                onChange={(e) => {
                  if (editing) set("date", e.target.value);
                  else if (e.target.value) navigate({ date: e.target.value });
                }}
              />
            </div>
          </div>

          {selected && (
            <>
              <div className="formfield log-pass">
                <label htmlFor="log-pass">Reading pass</label>
                <select
                  id="log-pass"
                  className="select"
                  value={values.pass}
                  onChange={(e) => set("pass", e.target.value)}
                >
                  <option value="auto">Automatically choose: read #{form.pass}</option>
                  {form.passes.map((p) => (
                    <option key={p.number} value={p.number}>
                      {p.number === 1 ? "Original read" : `Reread #${p.number - 1}`} ·{" "}
                      {statusText(p.status)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="formfield log-mode">
                <label htmlFor="log-mode">Activity label</label>
                <select
                  id="log-mode"
                  className="select"
                  value={values.mode}
                  onChange={(e) => {
                    set("mode", e.target.value);
                    if (e.target.value === "reading" && values.method === "audio_position")
                      set("method", "pages");
                  }}
                >
                  {Object.entries(ACTIVITY_LABELS).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              {editing?.log_type === "chapters" && values.method === "chapters" && (
                <p className="notice">
                  This historical session used exact chapter boundaries. You can update its time,
                  date and notes, but chapter-based entry is no longer available for new logs.
                </p>
              )}
              <div className="log-methods">
                {(
                  [
                    [
                      "pages",
                      "Time + Ending Page",
                      audio
                        ? "Enter the print-equivalent page reached"
                        : "Enter the page you stopped on",
                    ],
                    ["time_only", "Time Only", "Log minutes without tracking progress"],
                    ["percent", "Time + % Complete", "Track progress shown as a percentage"],
                    ...(audio
                      ? [["audio_position", "Time + Audio Position", "Track audiobook timestamps"]]
                      : []),
                  ] as [string, string, string][]
                ).map(([id, label, desc]) => (
                  <button
                    key={id}
                    type="button"
                    className={`method ${values.method === id ? "active" : ""}`}
                    aria-pressed={values.method === id}
                    onClick={() => set("method", id)}
                  >
                    {label}
                    <div className="desc">{desc}</div>
                  </button>
                ))}
              </div>

              <div className="formfield">
                <label htmlFor="log-start-time">Local session start time (editable)</label>
                <input
                  type="time"
                  className="input log-time"
                  id="log-start-time"
                  value={startTime}
                  onChange={(e) => {
                    setTimeTouched(true);
                    set("startTime", e.target.value);
                  }}
                />
                <p className="tiny">
                  {editing
                    ? "Use the local time when this session originally started."
                    : date === today
                      ? "Suggested from your device's clock. Correct it if your reading began earlier."
                      : "Backdated log: enter the actual start time if known; older times are never guessed."}{" "}
                  Leave blank if unknown.
                </p>
              </div>

              <div className="formgrid">
                <div className="formfield">
                  <label htmlFor="log-minutes">Session time (minutes)</label>
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={1440}
                    step={1}
                    id="log-minutes"
                    value={values.minutes}
                    onChange={(e) => set("minutes", e.target.value)}
                  />
                </div>

                {values.method === "pages" && (
                  <div className="formfield">
                    <label htmlFor="log-ending-page">
                      {values.mode === "audiobook"
                        ? "Print-edition equivalent page left off on"
                        : "Page left off on"}
                    </label>
                    <input
                      className="input"
                      type="number"
                      min={1}
                      step={1}
                      id="log-ending-page"
                      max={selected.page_count ?? undefined}
                      value={values.endingPage}
                      placeholder={`e.g. ${Number(form.startPage ?? 0) + 25}`}
                      onChange={(e) => set("endingPage", e.target.value)}
                    />
                    <p className="page-progress-source">
                      Starting from{" "}
                      <strong>
                        {form.startPage == null ? "unknown" : `page ${form.startPage}`}
                      </strong>{" "}
                      · {START_SOURCE_LABELS[form.startSource]}
                      {selected.page_count ? ` · ${selected.page_count} total pages` : ""}
                    </p>
                    {form.pagePreview && (
                      <p
                        className={`page-progress-result ${form.pagePreview.error ? "invalid" : ""}`}
                        role="status"
                      >
                        {form.pagePreview.error ??
                          `${form.pagePreview.pages} ${pagesWord} progressed (${form.startPage} → ${values.endingPage})`}
                      </p>
                    )}
                    {(editing || startOverride || form.context?.startPage == null) && (
                      <>
                        <label htmlFor="log-starting-page">Starting page before this session</label>
                        <input
                          className="input"
                          type="number"
                          min={0}
                          step={1}
                          id="log-starting-page"
                          value={values.startingPage}
                          placeholder="Required for older sessions"
                          onChange={(e) => set("startingPage", e.target.value)}
                        />
                      </>
                    )}
                    {!editing && form.context?.startPage != null && (
                      <button
                        type="button"
                        className="btn text"
                        onClick={() => setStartOverride((o) => !o)}
                      >
                        {startOverride ? "Hide starting-page editor" : "Correct starting page"}
                      </button>
                    )}
                    {editing?.log_type === "pages" &&
                      editing.start_page == null &&
                      editing.end_page == null && (
                        <p className="tiny">
                          This older log has a page count only. Leave both positions blank to keep{" "}
                          {editing.pages_read ?? "the original count"}
                          {editing.pages_read != null ? " pages" : ""}.
                        </p>
                      )}
                    {form.context?.hasLaterSessions && (
                      <p className="help">
                        Backdated entry: later session totals are not recalculated.{" "}
                        {form.context.laterSessionHasUnknownStart
                          ? "The next older-format log has no saved starting page; check for overlap."
                          : "Ending page cannot go beyond the next logged starting page."}
                      </p>
                    )}
                  </div>
                )}
                {values.method === "chapters" && (
                  <div className="formfield">
                    <label>
                      {values.mode === "audiobook"
                        ? "Exact page-equivalents from chapters"
                        : "Exact pages from chapters"}
                    </label>
                    <div className="input readout">
                      {form.chapterPages === null
                        ? "Mapping required"
                        : `${form.chapterPages} pages`}
                    </div>
                  </div>
                )}
                {values.method === "audio_position" && (
                  <div className="formfield">
                    <label>Audiobook progress</label>
                    <div className="input readout">Elapsed position · no page estimate</div>
                  </div>
                )}
              </div>

              {values.method === "percent" && (
                <>
                  <div className="formgrid">
                    {(["startingPercent", "endingPercent"] as const).map((key) => (
                      <div className="formfield" key={key}>
                        <label htmlFor={`log-${key}`}>
                          {key === "startingPercent" ? "Starting percentage" : "Ending percentage"}
                        </label>
                        <input
                          className="input"
                          id={`log-${key}`}
                          type="number"
                          min={0}
                          max={100}
                          step={0.01}
                          placeholder={
                            key === "startingPercent" ? form.previousPercent?.toString() : undefined
                          }
                          value={values[key] ?? ""}
                          onChange={(e) => set(key, e.target.value)}
                        />
                      </div>
                    ))}
                  </div>
                  <p className="tiny">
                    {form.previousPercent != null &&
                      !values.startingPercent &&
                      `Starting value: ${form.previousPercent}% from the previous log for this edition and reading pass. `}
                    {form.estimate != null
                      ? `~${form.estimate} estimated pages. `
                      : "A page estimate requires a valid percentage range and a known edition page count. "}
                    Measured reading speed uses exact page logs.
                  </p>
                </>
              )}

              {editing?.log_type === "chapters" && values.method === "chapters" && (
                <div className="notice">
                  Original chapter range: {editing.chapter_from ?? "?"}–{editing.chapter_to ?? "?"}.
                  The saved session stays available for edits to time, date and notes.
                </div>
              )}

              {values.method === "audio_position" && (
                <div className="formgrid">
                  <div className="formfield">
                    <label htmlFor="log-audio-start">Audiobook start position (minutes)</label>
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
                    <label htmlFor="log-audio-end">End position (minutes)</label>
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
                </div>
              )}

              {editing ? (
                <div className="formfield">
                  <label htmlFor="log-notes">Private session notes (optional)</label>
                  <textarea
                    className="input"
                    id="log-notes"
                    maxLength={2000}
                    value={values.notes ?? ""}
                    onChange={(e) => set("notes", e.target.value)}
                  />
                </div>
              ) : (
                <div className="timer reading-clock">
                  <div className="clock-top">
                    <div>
                      <strong>Optional reading stopwatch</strong>
                      <div className="tiny">
                        Start and pause while reading, or enter minutes above.
                      </div>
                    </div>
                    <span className="status-pill">
                      {clock.running ? "Running" : clock.hasTime ? "Paused" : "Ready"}
                    </span>
                  </div>
                  <strong className="clock-face" role="timer" aria-label="Elapsed reading time">
                    {clock.display}
                  </strong>
                  <div className="clock-actions">
                    <button type="button" className="btn sm primary" onClick={clock.toggle}>
                      {clock.running ? "Pause" : clock.hasTime ? "Resume" : "Start"}
                    </button>
                    <button
                      type="button"
                      className="btn sm"
                      disabled={!clock.hasTime}
                      onClick={() => set("minutes", String(clock.stopAndUse() || ""))}
                    >
                      Stop &amp; use time
                    </button>
                    <button type="button" className="btn sm" onClick={clock.reset}>
                      Reset
                    </button>
                  </div>
                  <p className="tiny">
                    Elapsed time comes from timestamps, not background ticks. The stopwatch is
                    stored on this device and cleared when you log out.
                  </p>
                </div>
              )}
            </>
          )}

          {!editing && selected && (selected.status === "reading" || selected.status === "tbr") && (
            <section className="card soft" aria-label="Book completion">
              <label className="inline" htmlFor="log-finish-book">
                <input
                  type="checkbox"
                  id="log-finish-book"
                  name="finishBook"
                  checked={finishBook}
                  onChange={(event) => {
                    const checked = event.target.checked;
                    setFinishBook(checked);
                    if (checked && selected.page_count && values.method === "pages") {
                      // The reader can still edit the suggested final page.
                      set("endingPage", String(selected.page_count));
                    } else if (checked && values.method === "percent") {
                      set("endingPercent", "100");
                    }
                  }}
                />
                <strong>I finished this book</strong>
              </label>
              {finishBook && (
                <div className="formgrid">
                  <p className="tiny span2">
                    This finishes the book with the reading session, rating and optional private review.
                    Completion time is calculated from the session's start time and minutes;
                    no separate finish-time entry is needed. Missing or ambiguous historical
                    start times remain unknown.
                  </p>
                  <div className="formfield">
                    <label htmlFor="log-finish-rating">My rating (optional)</label>
                    <select id="log-finish-rating" name="finishRating" className="select" defaultValue="">
                      <option value="">Leave current rating unchanged</option>
                      {Array.from({ length: 20 }, (_, i) => (i + 1) / 4).map((rating) => (
                        <option value={rating} key={rating}>{rating.toFixed(2)} ★</option>
                      ))}
                    </select>
                  </div>
                  <div className="formfield">
                    <label htmlFor="log-finish-visibility">Review visibility</label>
                    <select id="log-finish-visibility" name="finishVisibility" className="select" defaultValue="private">
                      <option value="private">Private — only me</option>
                      <option value="friends">Publish to accepted friends</option>
                    </select>
                    <p className="tiny">Only applies if you write a review; no review is published automatically.</p>
                  </div>
                  <div className="formfield span2">
                    <label htmlFor="log-finish-review">Optional written review</label>
                    <textarea id="log-finish-review" className="input" name="finishReview" rows={4} maxLength={8000}
                      placeholder="What did you think? Leave blank to finish without a review." />
                    <label className="inline">
                      <input type="checkbox" name="finishSpoiler" /> Contains spoilers
                    </label>
                    <p className="tiny">Writing a review replaces any existing written review for this book. Private notes are never published.</p>
                  </div>
                </div>
              )}
            </section>
          )}

          {save.state.error && (
            <div className="notice error" role="alert">
              {save.state.error}
            </div>
          )}
          {celebrateFinish && message?.startsWith("Book finished on ") && <Celebration key={completedSaves} label="Book completed!"/>}
          {save.state.message && (
            <div className="notice" role="status">
              {save.state.message}
            </div>
          )}
          <button className="btn primary block" type="submit" disabled={!selected || save.pending}>
            {save.pending ? "Saving…" : editing ? "Save changes" : finishBook ? "Finish book & save session" : "+ Save reading session"}
          </button>
          {editing && (
            <Link href={cancelHref} className="btn" onClick={discardDraft}>
              Cancel
            </Link>
          )}
        </form>
      )}
      {offline.ui}
    </section>
  );
}
