import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";

import { BookCover } from "@/components/BookCover";
import { getReadingLogHistory, HISTORY_PAGE_SIZE } from "@/data/reading-log-history";
import { ACTIVITY_LABELS, formatDate } from "@/lib/book-display";
import { HISTORY_PERIODS, historyPage, historyPeriod } from "@/lib/reading-log-history";
import type { ActivityMode } from "@/lib/types";
import { localToday } from "@/utils/local-today";

import { DeleteSessionButton } from "../DeleteSessionButton";

export const metadata: Metadata = { title: "Reading history" };

const PERIOD_LABELS: Record<string, string> = {
  "7": "Last 7 days",
  "30": "Last 30 days",
  "90": "Last 90 days",
  all: "All time",
};

function summary(s: {
  duration_minutes: number;
  log_type: string;
  end_page: number | null;
  pages_read: number | null;
  estimated_pages: number | null;
  progress_start_percent: number | null;
  progress_end_percent: number | null;
  start_local_time: string | null;
  read_number: number;
}) {
  const details = [`${s.duration_minutes} minutes`];
  if (s.start_local_time) details.push(`started ${s.start_local_time.slice(0, 5)}`);
  if (s.read_number > 1) details.push(`reread #${s.read_number - 1}`);
  if (s.log_type === "percent") {
    if (s.progress_start_percent != null && s.progress_end_percent != null) {
      details.push(`${s.progress_start_percent}–${s.progress_end_percent}%`);
    }
    if (s.estimated_pages != null) details.push(`~${s.estimated_pages} estimated pages`);
  } else if (s.log_type === "time_only") {
    details.push("time only; pages not tracked");
  } else {
    if (s.pages_read != null) details.push(`${s.pages_read} measured pages`);
    if (s.log_type === "pages" && s.end_page != null) details.push(`left off at p. ${s.end_page}`);
  }
  return details.join(" · ");
}

export default async function ReadingHistoryPage({ searchParams }: PageProps<"/log/history">) {
  const params = await searchParams;
  const period = historyPeriod(params.period);
  const page = historyPage(params.page);
  const selectedId = z.guid().safeParse(params.book);
  const mode: "all" | ActivityMode =
    typeof params.mode === "string" && params.mode in ACTIVITY_LABELS
      ? (params.mode as ActivityMode)
      : "all";
  const today = await localToday();
  const { books, selectedBook, sessions, total } = await getReadingLogHistory({
    today,
    period,
    bookId: selectedId.success ? selectedId.data : null,
    mode,
    page,
  });
  const byId = new Map(books.map((book) => [book.id, book]));
  const groups = new Map<string, typeof sessions>();
  for (const session of sessions) {
    const date = session.session_date;
    if (!groups.has(date)) groups.set(date, []);
    groups.get(date)!.push(session);
  }
  const lastPage = Math.max(1, Math.ceil(total / HISTORY_PAGE_SIZE));
  const hrefFor = (number: number) => {
    const qs = new URLSearchParams({ period, mode, page: String(number) });
    if (selectedBook) qs.set("book", selectedBook);
    return `/log/history?${qs}`;
  };

  return (
    <article>
      <Link href="/log" className="back-link">
        ← Log Reading
      </Link>
      <div className="eyebrow">Your reading journal</div>
      <h1 className="heading">Reading history</h1>
      <p className="subtitle">
        Browse and edit older reading sessions across multiple days. Each record is your own
        activity; deleting a session updates its book progress.
      </p>
      <section className="card">
        <form
          action="/log/history"
          method="get"
          className="toolbar"
          aria-label="Filter reading history"
        >
          <label className="formfield">
            <span>Period</span>
            <select className="select" name="period" defaultValue={period}>
              {HISTORY_PERIODS.map((p) => (
                <option key={p} value={p}>
                  {PERIOD_LABELS[p]}
                </option>
              ))}
            </select>
          </label>
          <label className="formfield">
            <span>Book</span>
            <select className="select" name="book" defaultValue={selectedBook ?? ""}>
              <option value="">All books</option>
              {books.map((book) => (
                <option key={book.id} value={book.id}>
                  {book.title}
                </option>
              ))}
            </select>
          </label>
          <label className="formfield">
            <span>Mode</span>
            <select className="select" name="mode" defaultValue={mode}>
              <option value="all">All reading types</option>
              {Object.entries(ACTIVITY_LABELS).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="btn primary">
            Apply filters
          </button>
        </form>
      </section>
      <p className="tiny" role="status">
        {total} session{total === 1 ? "" : "s"} matched · page {Math.min(page, lastPage)} of{" "}
        {lastPage}
      </p>
      {sessions.length === 0 ? (
        <section className="card soft">
          <p>No sessions in this range. Choose a longer period or another book.</p>
          <Link href="/log" className="btn sm">
            Log a session
          </Link>
        </section>
      ) : (
        [...groups.entries()].map(([date, daySessions]) => (
          <section className="card" key={date}>
            <h2 className="section-title">{formatDate(date)}</h2>
            {daySessions.map((s) => {
              const book = byId.get(s.user_book_id);
              return (
                <div className="session-breakdown" key={s.id}>
                  <div className="inline session-book">
                    {book && (
                      <BookCover
                        title={book.title}
                        author={book.author}
                        coverUrl={book.cover_url} bookId={book.id}
                        size="small"
                      />
                    )}
                    <div>
                      {book ? (
                        <Link href={`/books/${book.id}`}>
                          <strong>{book.title}</strong>
                        </Link>
                      ) : (
                        <strong>Book no longer in your library</strong>
                      )}
                      <p className="tiny">{summary(s)}</p>
                      <div className="toolbar">
                        <span className={`status-pill activity-${s.activity_mode || "reading"}`}>
                          {ACTIVITY_LABELS[(s.activity_mode || "reading") as ActivityMode]}
                        </span>
                        <Link
                          className="btn sm"
                          href={`/log?date=${s.session_date}&book=${s.user_book_id}&edit=${s.id}`}
                        >
                          Edit session
                        </Link>
                        <DeleteSessionButton sessionId={s.id} />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </section>
        ))
      )}
      {lastPage > 1 && (
        <nav className="toolbar" aria-label="Reading history pages">
          {page > 1 && (
            <Link className="btn sm" href={hrefFor(page - 1)}>
              ← Previous
            </Link>
          )}
          {page < lastPage && (
            <Link className="btn sm" href={hrefFor(page + 1)}>
              Next →
            </Link>
          )}
        </nav>
      )}
    </article>
  );
}
