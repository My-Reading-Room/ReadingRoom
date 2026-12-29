import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";

import { BookCover } from "@/components/BookCover";
import { getLogData, type LogSession } from "@/data/log";
import { ACTIVITY_LABELS, formatDate } from "@/lib/book-display";
import { sessionSummary } from "@/lib/session-summary";
import type { ActivityMode } from "@/lib/types";
import { getDailyTarget } from "@/data/today";
import { numberInWords } from "@/lib/today";
import { localToday } from "@/utils/local-today";

import { DeleteSessionButton } from "./DeleteSessionButton";
import { LogForm } from "./LogForm";

export const metadata: Metadata = { title: "Log reading" };

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const modeOf = (s: LogSession) => (s.activity_mode || "reading") as ActivityMode;
const positive = (n: number | null) => (n && n > 0 ? n : 0);
const fmtTime = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`);

export default async function LogPage({ searchParams }: PageProps<"/log">) {
  const params = await searchParams;
  const today = await localToday();
  const requested = typeof params.date === "string" && ISO.test(params.date) ? params.date : today;
  const date = requested > today ? today : requested;
  const show =
    typeof params.show === "string" && params.show in ACTIVITY_LABELS ? params.show : "all";

  const edit = z.guid().safeParse(params.edit);
  const { userId, books, selected, daySessions, bookSessions, editing } = await getLogData(
    date,
    typeof params.book === "string" ? params.book : null,
    edit.success ? edit.data : null,
  );

  const shown = daySessions.filter((s) => show === "all" || modeOf(s) === show);
  const minutes = shown.reduce((n, s) => n + positive(s.duration_minutes), 0);
  const physical = shown
    .filter((s) => modeOf(s) !== "audiobook")
    .reduce((n, s) => n + positive(s.pages_read), 0);
  const audio = shown
    .filter((s) => modeOf(s) === "audiobook")
    .reduce((n, s) => n + positive(s.pages_read), 0);
  const estimated = shown.reduce((n, s) => n + positive(s.estimated_pages), 0);
  const bookIds = [...new Set(shown.map((s) => s.user_book_id))];
  const titleOf = new Map(books.map((b) => [b.id, b]));
  const showHref = (mode: string) => {
    const q = new URLSearchParams({
      date,
      ...(selected ? { book: selected.id } : {}),
      ...(mode !== "all" ? { show: mode } : {}),
    });
    return `/log?${q}`;
  };

  const target = date === today ? await getDailyTarget(date) : null;
  const dayMinutes = daySessions.reduce((n, s) => n + positive(s.duration_minutes), 0);
  const left = target != null ? Math.max(0, target - dayMinutes) : 0;

  return (
    <div className="log-page">
      <h1 className="page-title">{editing ? "Edit this session" : "What did you read?"}</h1>
      {params.updated === "1" && !editing && (
        <p className="notice" role="status">
          Reading session updated.
        </p>
      )}
      <div className="log-layout">
        {/* Not keyed on the book version: a save must not remount the form and drop its message. */}
        <LogForm
          // Keyed on the requested book, not the resolved one: finishing the default
          // book changes the default, and a remount would drop the confirmation.
          key={`${editing?.id ?? (typeof params.book === "string" ? params.book : "default")}-${date}`}
          userId={userId}
          books={books}
          selected={selected}
          bookSessions={bookSessions}
          date={date}
          today={today}
          editing={editing}
        />
        <aside className="log-day" aria-labelledby="log-day-title">
          <h2 id="log-day-title">{date === today ? "Today so far" : formatDate(date)}</h2>
          {target != null && (
            <div className="log-day-goal">
              <p className="hand-note">
                {dayMinutes} of {target} minutes
              </p>
              <p className="log-help">
                {left
                  ? `${numberInWords(left).replace(/^./, (c) => c.toUpperCase())} more and today counts.`
                  : "Today counts. Stay as long as you like."}
              </p>
            </div>
          )}
          <p className="log-help">
            {fmtTime(minutes)} · {physical + audio} pages
            {audio ? ` (${audio} from audiobooks)` : ""}
            {estimated ? ` · about ${estimated} estimated` : ""}
          </p>
          <nav className="log-filter" aria-label="Show sessions by how you read">
            {(["all", ...Object.keys(ACTIVITY_LABELS)] as string[]).map((mode) => (
              <Link
                key={mode}
                href={showHref(mode)}
                replace
                scroll={false}
                aria-current={show === mode ? "page" : undefined}
              >
                {mode === "all" ? "All" : ACTIVITY_LABELS[mode as ActivityMode]}
              </Link>
            ))}
          </nav>
          {bookIds.length === 0 ? (
            <p className="log-help">Nothing logged for this day yet.</p>
          ) : (
            bookIds.map((id) => {
              const book = titleOf.get(id);
              const records = shown.filter((s) => s.user_book_id === id);
              if (!book) return null;
              return (
                <div key={id} className="log-day-book">
                  <Link
                    href={`/books/${book.id}`}
                    className="log-day-cover"
                    aria-hidden="true"
                    tabIndex={-1}
                  >
                    <BookCover title={book.title} author={book.author} coverUrl={book.cover_url} />
                  </Link>
                  <div>
                    <Link href={`/books/${book.id}`} className="log-day-title">
                      {book.title}
                    </Link>
                    {records.map((s) => (
                      <div key={s.id} className="log-day-session">
                        <p>
                          {sessionSummary(s)}
                          <br />
                          <span className="log-help">
                            {ACTIVITY_LABELS[modeOf(s)]}
                            {s.start_local_time ? `, ${s.start_local_time.slice(0, 5)}` : ""}
                            {s.read_number > 1 ? `, reread ${s.read_number - 1}` : ""}
                          </span>
                        </p>
                        <div className="log-day-actions">
                          <Link
                            href={`${showHref(show)}&edit=${s.id}`}
                            className="btn-link"
                            aria-label={`Edit ${book.title} reading session`}
                          >
                            Edit
                          </Link>
                          <DeleteSessionButton sessionId={s.id} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })
          )}
          <Link href="/log/history" className="btn-link">
            See earlier sessions
          </Link>
        </aside>
      </div>
    </div>
  );
}
