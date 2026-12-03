import Link from "next/link";

import { BookCover } from "@/components/BookCover";
import { READING_MODES } from "@/lib/book-mode-minutes";
import { bookModeByBook } from "@/lib/book-mode-by-book";
import type { ReadingSession, UserBook } from "@/lib/types";

import { MODE_COLORS, MODE_TEXT } from "./context";

/** A per-book gallery of actual timed reading methods; never infer durations. */
export function BookModeDonuts({
  books, sessions, title, description,
}: {
  books: UserBook[];
  sessions: ReadingSession[];
  title: string;
  description: string;
}) {
  const rows = bookModeByBook(books, sessions);
  return (
    <section className="card settings-row book-mode-section" aria-label={title}>
      <h3 className="small-title">{title}</h3>
      <p className="section-sub">{description}</p>
      {rows.length ? (
        <div className="insight-book-mode-grid">
          {rows.map(({ book, sessionCount, buckets, totalMinutes }) => {
            let offset = 0;
            const stops = buckets.filter((bucket) => bucket.minutes > 0).map((bucket) => {
              const start = offset;
              offset += (100 * bucket.minutes) / totalMinutes;
              return `${MODE_COLORS[bucket.mode]} ${start.toFixed(5)}% ${offset.toFixed(5)}%`;
            });
            const label = buckets.filter((bucket) => bucket.minutes > 0)
              .map((bucket) => `${MODE_TEXT[bucket.mode]}: ${bucket.percent}%`).join(", ");
            return (
              <article key={book.id} className="insight-book-mode-card">
                <div className="insight-book-mode-title">
                  <BookCover title={book.title} author={book.author} coverUrl={book.cover_url}
                    bookId={book.id} size="small" />
                  <div className="insight-book-mode-info">
                    <Link href={`/books/${book.id}`}><strong>{book.title}</strong></Link>
                    <small>{book.author || "Unknown author"}</small>
                    <small>{sessionCount} {sessionCount === 1 ? "session" : "sessions"}</small>
                  </div>
                </div>
                {totalMinutes > 0 ? (
                  <div className="insight-book-mode-content">
                    <div className="insight-book-mode-donut" role="img"
                      aria-label={`${book.title}: ${label}`}
                      style={{ background: `conic-gradient(${stops.join(", ")})` }}>
                      <span aria-hidden="true">
                        {totalMinutes >= 60 ? (totalMinutes / 60).toFixed(1) : Math.round(totalMinutes)}
                        <small>{totalMinutes >= 60 ? "hr" : "min"}</small>
                      </span>
                    </div>
                    <div className="insight-book-mode-legend">
                      {READING_MODES.map((mode) => {
                        const bucket = buckets.find((item) => item.mode === mode)!;
                        return bucket.minutes > 0 ? (
                          <div key={mode}>
                            <i style={{ background: MODE_COLORS[mode] }} aria-hidden="true" />
                            <span>{MODE_TEXT[mode]} · <strong>{bucket.percent}%</strong></span>
                          </div>
                        ) : null;
                      })}
                    </div>
                  </div>
                ) : (
                  <p className="tiny">No timed sessions — reading methods are unavailable.</p>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <p className="notice">No reading sessions for books in this view.</p>
      )}
      <p className="tiny">Reading, audiobook, and Read + Listen are separate categories. Percentages describe logged minutes, not book completion. Time-only sessions count; untimed sessions have no inferred duration.</p>
    </section>
  );
}
