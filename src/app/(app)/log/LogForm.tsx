"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { useActionForm } from "@/hooks/useActionForm";
import { useOfflineReadingQueue } from "@/hooks/useOfflineReadingQueue";
import { useReadingClock } from "@/hooks/useReadingClock";
import { START_SOURCE_LABELS, useSessionLogForm } from "@/hooks/useSessionLogForm";
import { ACTIVITY_LABELS, statusText } from "@/lib/book-display";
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

  return (
    <section className="card">
      <h2 className="section-title">{editing ? "Edit reading session" : "New reading session"}</h2>
      {books.length === 0 ? (
        <div className="notice warn">
          Add a book to your library before logging reading.{" "}
          <Link href="/library/add?from=log">+ Add a book</Link>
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

          <div className="formgrid">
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
                disabled={Boolean(editing)}
                value={selected?.id ?? ""}
                onChange={(e) => navigate({ book: e.target.value, updated: "" })}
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
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => setScope(scope === "all" ? "reading" : "all")}
                >
                  {scope === "all" ? "Back to currently reading" : "Choose another book"}
                </button>
                <Link className="btn sm" href="/library/add?from=log">
                  + Add a new book
                </Link>
              </div>
              <p className="tiny">
                {scope === "all"
                  ? "Searching your full library. Select a past book to backdate a session. Logging a TBR book moves it to Currently Reading."
                  : `Showing ${choices.length} currently reading book${choices.length === 1 ? "" : "s"}.`}
              </p>
            </div>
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
                    [
                      "percent",
                      "Time + Percentage",
                      "From an e-reader's % progress; pages are estimated",
                    ],
                    ["time_only", "Time only", "Track minutes without pages"],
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
                  {date === today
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
                    {(startOverride || form.context?.startPage == null) && (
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
                    {form.context?.startPage != null && (
                      <button
                        type="button"
                        className="btn text"
                        onClick={() => setStartOverride((o) => !o)}
                      >
                        {startOverride ? "Hide starting-page editor" : "Correct starting page"}
                      </button>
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
                {values.method === "time_only" && (
                  <div className="formfield">
                    <label>Progress</label>
                    <div className="input readout">Minutes only · pages not tracked</div>
                  </div>
                )}
                {values.method === "audio_position" && (
                  <div className="formfield">
                    <label>Audiobook progress</label>
                    <div className="input readout">Elapsed position · no page estimate</div>
                  </div>
                )}
              </div>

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

              {values.method === "percent" && (
                <div className="formgrid">
                  <div className="formfield">
                    <label htmlFor="log-start-percent">Starting %</label>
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
                    <p className="tiny">
                      {form.previousPercent == null
                        ? "No earlier percentage log for this edition and reading pass."
                        : `Continues from your last log at ${form.previousPercent}%.`}
                    </p>
                  </div>
                  <div className="formfield">
                    <label htmlFor="log-end-percent">Ending %</label>
                    <input
                      className="input"
                      id="log-end-percent"
                      inputMode="decimal"
                      value={values.endingPercent}
                      onChange={(e) => set("endingPercent", e.target.value)}
                    />
                    <p className="page-progress-result" role="status">
                      {form.estimate == null
                        ? selected.page_count
                          ? "Enter both percentages to estimate pages."
                          : "Add the edition's page count to estimate pages."
                        : `~${form.estimate} estimated pages (kept apart from measured pages)`}
                    </p>
                  </div>
                </div>
              )}

              <div className="formfield">
                <label htmlFor="log-notes">Private notes (optional)</label>
                <textarea
                  id="log-notes"
                  className="textarea"
                  maxLength={2000}
                  rows={2}
                  value={values.notes ?? ""}
                  onChange={(e) => set("notes", e.target.value)}
                />
                <p className="tiny">
                  Only you can see session notes, even if friends see the session.
                </p>
              </div>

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
                  Elapsed time comes from timestamps, not background ticks. The stopwatch is stored
                  on this device and cleared when you log out.
                </p>
              </div>
            </>
          )}

          {selected && canFinish && (
            <div className="formfield finish-book">
              <label className="inline" htmlFor="log-finish-book">
                <input
                  type="checkbox"
                  id="log-finish-book"
                  checked={finishBook}
                  onChange={(e) => setFinishBook(e.target.checked)}
                />{" "}
                <strong>I finished this book with this session</strong>
              </label>
              {finishBook && (
                <>
                  <p className="tiny">
                    Saves the session and marks this read-through finished together. The finish time
                    is the session&apos;s start plus its minutes; without a start time, only the
                    date is kept.
                  </p>
                  <label htmlFor="log-finish-rating">My rating (optional)</label>
                  <select
                    id="log-finish-rating"
                    name="finishRating"
                    className="select"
                    defaultValue=""
                  >
                    <option value="">
                      {selected.rating ? `Keep ${selected.rating} ★` : "No rating"}
                    </option>
                    {Array.from({ length: 20 }, (_, i) => (20 - i) / 4).map((r) => (
                      <option key={r} value={r}>
                        {r} ★
                      </option>
                    ))}
                  </select>
                  <label htmlFor="log-finish-review">Review (optional)</label>
                  <textarea
                    id="log-finish-review"
                    name="finishReview"
                    className="textarea"
                    rows={4}
                    maxLength={REVIEW_MAX}
                    placeholder="What did you think? Leave blank to finish without one."
                  />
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
                  <label className="inline">
                    <input type="checkbox" name="finishSpoiler" /> Contains spoilers
                  </label>
                  <p className="tiny">
                    A review here replaces any review you&apos;ve already written for this book.
                    Your rating shows with it.
                  </p>
                </>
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
          <button className="btn primary block" type="submit" disabled={!selected || save.pending}>
            {save.pending
              ? "Saving…"
              : editing
                ? "Save changes"
                : finishBook && canFinish
                  ? "Save session & finish book"
                  : "+ Save reading session"}
          </button>
          {editing && (
            <button type="button" className="btn block" onClick={() => navigate({ edit: "" })}>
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
