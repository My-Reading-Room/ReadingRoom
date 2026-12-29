"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { BookCover } from "@/components/BookCover";
import type { LogBook, LogSession } from "@/data/log";
import { useActionForm } from "@/hooks/useActionForm";
import { useOfflineReadingQueue } from "@/hooks/useOfflineReadingQueue";
import { useReadingClock } from "@/hooks/useReadingClock";
import { useSessionLogForm } from "@/hooks/useSessionLogForm";
import { suggestedLocalSessionTime } from "@/lib/session-start-suggestion";
import { numberInWords } from "@/lib/today";

import type { LogActionState } from "../actions";
import { OfflineReadingQueue } from "../OfflineReadingQueue";
import { TodayCandle } from "@/components/TodayCandle";

type Props = {
  userId: string;
  book: LogBook;
  bookSessions: LogSession[];
  today: string;
  target: number;
  /** Minutes already logged today, before this session. */
  earlierMinutes: number;
};

const minutesText = (n: number) => `${n} ${n === 1 ? "minute" : "minutes"}`;
const pagesText = (n: number) => `${n} ${n === 1 ? "page" : "pages"}`;

/**
 * Reading now: start, pause and finish the stopwatch, then save the minutes
 * (and optionally the page reached) through the same save action and offline
 * queue as the Log form. Elapsed time comes from timestamps, so locking the
 * phone or closing the page does not lose time.
 */
export function ReadingTimer({ userId, book, bookSessions, today, target, earlierMinutes }: Props) {
  const clock = useReadingClock(userId);
  const form = useSessionLogForm(book, bookSessions, today);
  const offline = useOfflineReadingQueue(userId);
  const save = useActionForm<LogActionState>(offline.submit, {});
  const [step, setStep] = useState<"run" | "done" | "saved">("run");
  const { values, set } = form;

  // Listening books keep their mode; the page is the print page reached.
  const lastMode = [...bookSessions].sort((a, b) =>
    String(b.session_date).localeCompare(String(a.session_date)),
  )[0]?.activity_mode;
  const mode = lastMode ?? "reading";
  const listening = mode === "audiobook";
  const method = values.endingPage ? "pages" : "time_only";
  const startTime = suggestedLocalSessionTime({
    date: today,
    clockStartedAtMs: clock.firstStartedAtMs,
  });
  const runningMinutes = Math.floor(
    (clock.display.split(":").reduce((n, part) => n * 60 + Number(part), 0) || 0) / 60,
  );
  const sofar = earlierMinutes + (step === "run" ? runningMinutes : Number(values.minutes) || 0);
  const left = Math.max(0, target - sofar);

  // After a successful save: clear the device stopwatch and show the confirmation.
  const { message } = save.state;
  const [handled, setHandled] = useState(message);
  if (message !== handled) {
    setHandled(message);
    if (message) setStep("saved");
  }
  const resetClock = clock.reset;
  useEffect(() => {
    if (message) resetClock();
  }, [message, resetClock]);

  const preview =
    values.endingPage && form.pagePreview
      ? form.pagePreview.error
        ? { text: form.pagePreview.error, bad: true }
        : {
            text: `${pagesText(form.pagePreview.pages ?? 0)}, from ${form.startPage} to ${values.endingPage}`,
          }
      : { text: "Leave this empty to save only the time." };

  return (
    <div className="timer-page">
      <div className="timer-wall paint-wall">
        <Link className="timer-back" href="/today">
          ← Back to Today
        </Link>
        <div className="timer-face">
          <div>
            <p className="timer-state">
              {clock.running
                ? listening
                  ? "Listening to"
                  : "Reading"
                : clock.hasTime
                  ? "Paused in"
                  : "Ready for"}{" "}
              <em>{book.title}</em>
            </p>
            <p
              className="timer-clock"
              role="timer"
              aria-label={`${minutesText(runningMinutes)} so far`}
            >
              {clock.display}
            </p>
            {book.current_page ? (
              <p className="timer-note">You left off on page {book.current_page}</p>
            ) : null}
          </div>
          <div className="timer-art" aria-hidden="true">
            <div className="timer-cover">
              <BookCover title={book.title} author={book.author} coverUrl={book.cover_url} />
            </div>
            <TodayCandle minutes={sofar} target={target} />
          </div>
        </div>
      </div>

      <main className="timer-body">
        {step === "run" && (
          <>
            <div className="timer-actions">
              <button type="button" className="btn-paint" onClick={clock.toggle}>
                {clock.running ? "Pause" : clock.hasTime ? "Keep going" : "Start the clock"}
              </button>
              <button
                type="button"
                className="btn-paint gold"
                disabled={!clock.hasTime}
                onClick={() => {
                  set("minutes", String(clock.stopAndUse() || 1));
                  set("mode", mode);
                  setStep("done");
                }}
              >
                I am done
              </button>
              <button
                type="button"
                className="btn-link"
                disabled={!clock.hasTime}
                onClick={clock.reset}
              >
                Start over
              </button>
            </div>
            <p className="timer-goal">
              {left
                ? `${numberInWords(left).replace(/^./, (c) => c.toUpperCase())} more ${left === 1 ? "minute" : "minutes"} and today counts.${
                    earlierMinutes ? ` You already read ${earlierMinutes} earlier.` : ""
                  }`
                : `You made today’s ${numberInWords(target)} minutes. Stay as long as you like.`}
            </p>
            <p className="log-help">
              You can lock your phone or close this page. The clock keeps the right time.
            </p>
          </>
        )}

        {step === "done" && (
          <form onSubmit={save.onSubmit} className="timer-done">
            <input type="hidden" name="bookId" value={book.id} />
            <input type="hidden" name="bookVersion" value={book.updated_at} />
            <input type="hidden" name="today" value={today} />
            {Object.entries({ ...values, method, startTime }).map(([k, v]) => (
              <input key={k} type="hidden" name={k} value={v} />
            ))}
            <h2>
              You {listening ? "listened" : "read"} for {minutesText(Number(values.minutes) || 0)}
            </h2>
            <div className="formfield">
              <label htmlFor="timer-page">
                {listening ? "Print page you reached" : "Stopped on page"}
              </label>
              <input
                id="timer-page"
                className="input"
                inputMode="numeric"
                value={values.endingPage}
                placeholder={form.startPage != null ? `After ${form.startPage}` : undefined}
                onChange={(e) => set("endingPage", e.target.value.replace(/[^0-9]/g, ""))}
              />
            </div>
            <p className={preview.bad ? "log-result is-bad" : "log-result"} role="status">
              {preview.text}
            </p>
            {save.state.error && (
              <div className="notice error" role="alert">
                {save.state.error}
              </div>
            )}
            <div className="timer-actions">
              <button
                className="btn-paint"
                type="submit"
                disabled={save.pending || Boolean(preview.bad)}
              >
                {save.pending ? "Saving…" : "Save session"}
              </button>
              <Link className="btn-link" href={`/log?book=${book.id}`}>
                Add more details
              </Link>
              <button
                type="button"
                className="btn-link"
                onClick={() => {
                  clock.toggle();
                  setStep("run");
                }}
              >
                Keep reading
              </button>
            </div>
          </form>
        )}

        {step === "saved" && (
          <div className="timer-saved" role="status">
            <h2>Saved to your journal</h2>
            <p>{save.state.message}</p>
            <div className="timer-actions">
              <Link className="btn-paint" href="/today">
                Back to Today
              </Link>
              <Link className="btn-link" href={`/books/${book.id}`}>
                Open {book.title}
              </Link>
            </div>
          </div>
        )}
        <OfflineReadingQueue
          queue={offline}
          bookVersions={new Map([[book.id, book.updated_at]])}
          titles={new Map([[book.id, book.title]])}
        />
      </main>
    </div>
  );
}
