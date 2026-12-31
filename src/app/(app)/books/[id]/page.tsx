import type { Metadata } from "next";
import Link from "next/link";

import { BookCover } from "@/components/BookCover";
import { RereadComparisonCard } from "@/components/RereadComparisonCard";
import { ReviewBody } from "@/components/ReviewBody";
import { getBookDetail } from "@/data/books";
import { getReadingPlan } from "@/data/reading-plans";
import { getMyShelves } from "@/data/reader-shelves";
import { getBookReview } from "@/data/reviews";
import { recentJournal } from "@/lib/book-journal";
import { readingPassMetrics } from "@/lib/reading-history";
import { seriesMetadata } from "@/lib/series-insights";
import { plainTitle, seriesLabel } from "@/lib/series-shelf";
import { forecastFinish } from "@/lib/reading-plan";
import { hoursLeft, hoursLeftText } from "@/lib/today";
import { localToday } from "@/utils/local-today";
import { Icon } from "@/components/Icon";

import { FavoriteToggle, RereadButton } from "./BookActions";
import { ReadHistoryCard, ReadingDaysCard, SpeedCard } from "./BookInsights";
import { BookShelves } from "./BookShelves";
import { PacePlanner } from "./PacePlanner";
import { ReviewEditor } from "./ReviewEditor";
import { SeriesPanel } from "./SeriesPanel";

export async function generateMetadata({ params }: PageProps<"/books/[id]">): Promise<Metadata> {
  const { book } = await getBookDetail((await params).id);
  return { title: book.title };
}

const STATE: Record<string, string> = {
  reading: "Reading now",
  tbr: "Waiting for you",
  finished: "Finished",
  dnf: "Set aside for now",
};

/**
 * One book: what it is, where you are in it, what to do next and your recent
 * sessions. Editing lives at /books/[id]/edit. Friends see a read-only page
 * without the owner's private notes.
 */
export default async function BookPage({ params, searchParams }: PageProps<"/books/[id]">) {
  const { book, editable, sessions } = await getBookDetail((await params).id);
  const writingReview = editable && (await searchParams).review === "1";
  const today = await localToday();
  const [review, myShelves, plan] = await Promise.all([
    getBookReview(book.id),
    editable ? getMyShelves() : null,
    // The planner is for your own book while you're reading it.
    editable && book.status === "reading" ? getReadingPlan(book.id) : null,
  ]);

  const reading = book.status === "reading";
  const total = Number(book.page_count) || 0;
  const page = Number(book.current_page) || 0;
  const percent = total ? Math.min(100, Math.round((page / total) * 100)) : null;
  const hours = reading ? hoursLeft(book, sessions) : null;
  const lastMode = [...sessions].sort((a, b) =>
    String(b.session_date).localeCompare(String(a.session_date)),
  )[0]?.activity_mode;
  const journal = recentJournal(sessions, today);
  const passMetrics = readingPassMetrics(book, sessions, { today });
  // Goodreads style: "Dune (Dune, #1)", from saved series fields or a Goodreads title.
  const series = seriesLabel(book);
  const seriesName = seriesMetadata(book).series_name;

  return (
    <article className="book-page">
      <div className="book-grid">
        <aside className="book-side">
          <div className="book-side-cover">
            <BookCover title={book.title} author={book.author} coverUrl={book.cover_url} />
          </div>
          <dl className="book-facts">
            <div>
              <dt>First published</dt>
              <dd>{book.original_published_year || book.published_year || "Not recorded"}</dd>
            </div>
            <div>
              <dt>Length</dt>
              <dd>{total ? `${total} pages` : "Not recorded"}</dd>
            </div>
            <div>
              <dt>Kind</dt>
              <dd>{book.genres?.[0] || "Not set"}</dd>
            </div>
            <div>
              <dt>{editable ? "Your rating" : "Their rating"}</dt>
              <dd>{book.rating != null ? `${book.rating} of 5` : "Not rated yet"}</dd>
            </div>
          </dl>
        </aside>

        <div className="book-main">
          <header className="book-head">
            <div className="book-head-cover" aria-hidden="true">
              <BookCover title={book.title} author={book.author} coverUrl={book.cover_url} />
            </div>
            <div>
              <p className="book-state">
                {STATE[book.status] ?? book.status}
                {book.favorite && (
                  <span className="book-heart">
                    {" · "}
                    <Icon name="heart" className="tinted" /> a favorite
                  </span>
                )}
              </p>
              <h1 className="page-title book-title">
                {series ? plainTitle(book.title) : book.title}
                {series && <span className="book-title-series"> ({series})</span>}
              </h1>
              {book.author && <p className="book-author">{book.author}</p>}
            </div>
          </header>

          {book.description && <p className="book-about">{book.description}</p>}

          {reading && (
            <div className="book-progress">
              {percent != null && (
                <>
                  <div className="book-progress-line">
                    <span>
                      <strong>Page {page}</strong> of {total}
                    </span>
                    <strong>{percent}%</strong>
                  </div>
                  <div
                    className="paint-track"
                    role="progressbar"
                    aria-label="Reading progress"
                    aria-valuenow={percent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div className="paint-fill" style={{ width: `${percent}%` }} />
                  </div>
                </>
              )}
              <p className="book-muted">
                {hours != null
                  ? hoursLeftText(hours)
                  : total > page
                    ? `${total - page} pages left`
                    : null}
              </p>
              {plan && (
                <details className="book-fold">
                  <summary>When will I finish?</summary>
                  <PacePlanner
                    bookId={book.id}
                    plan={plan}
                    forecast={forecastFinish(book, sessions, plan, today)}
                    today={today}
                  />
                </details>
              )}
            </div>
          )}

          {editable && (
            <div className="book-actions">
              {reading || book.status === "tbr" ? (
                <Link className="btn-paint" href={`/log/timer?book=${book.id}`}>
                  {reading
                    ? lastMode === "audiobook"
                      ? "Start listening"
                      : "Start reading"
                    : "Start this book"}
                </Link>
              ) : (
                <RereadButton
                  bookId={book.id}
                  title={book.title}
                  label={book.status === "dnf" ? "Pick it back up" : "Read it again"}
                />
              )}
              {reading && (
                <Link className="btn-link" href={`/log?book=${book.id}`}>
                  Log pages
                </Link>
              )}
              <FavoriteToggle bookId={book.id} favorite={book.favorite} />
              {myShelves && (
                <details className="book-fold inline">
                  <summary>Put on a shelf</summary>
                  <BookShelves
                    bookId={book.id}
                    shelves={myShelves.shelves}
                    onShelves={myShelves.shelvesByBook[book.id] ?? []}
                  />
                </details>
              )}
            </div>
          )}

          <section className="book-journal" aria-labelledby="journal-title">
            <h2 id="journal-title">
              {editable ? "Your reading journal" : "Their reading journal"}
            </h2>
            {journal.length ? (
              <ul>
                {journal.map((row) => (
                  <li key={row.key}>
                    <span>
                      <strong>{row.day}</strong>, {row.amount}
                    </span>
                    <span>{row.time}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="book-muted">
                {book.status === "tbr"
                  ? "Your sessions will gather here once you begin."
                  : "No sessions were logged for this one."}
              </p>
            )}
          </section>

          {seriesName && <SeriesPanel bookId={book.id} seriesName={seriesName} />}

          {passMetrics.length > 1 && (
            <section className="book-section" aria-labelledby="rereads-title">
              <h2 id="rereads-title">First read and rereads</h2>
              {passMetrics.slice(1).map((pass) => (
                <RereadComparisonCard key={pass.number} original={passMetrics[0]} reread={pass} />
              ))}
            </section>
          )}

          <details className="book-fold">
            <summary>Numbers for this book</summary>
            <div className="book-insights">
              <ReadHistoryCard book={book} />
              <ReadingDaysCard book={book} sessions={sessions} today={today} />
              <SpeedCard sessions={sessions} />
            </div>
          </details>

          {writingReview ? (
            <section id="review" className="book-section">
              <ReviewEditor bookId={book.id} rating={book.rating} review={review} />
            </section>
          ) : (
            review && (
              <section id="review" className="book-section" aria-labelledby="review-title">
                <h2 id="review-title">{editable ? "Your review" : "Their review"}</h2>
                <ReviewBody body={review.body} spoiler={review.spoiler} rating={book.rating} />
              </section>
            )
          )}

          {editable && (
            <nav className="book-links" aria-label="More for this book">
              <Link className="btn-link" href={`/books/${book.id}/edit`}>
                Edit details
              </Link>
              <Link className="btn-link" href={`/books/${book.id}/edit#edition`}>
                Change edition
              </Link>
              <Link className="btn-link" href={`/log/history?book=${book.id}&period=all`}>
                Reading history
              </Link>
              {!writingReview && (
                <Link
                  className="btn-link"
                  href={`/books/${book.id}?review=1#review`}
                  scroll={false}
                >
                  {review
                    ? "Edit your review"
                    : book.status === "finished"
                      ? "Write a review"
                      : "Write a note"}
                </Link>
              )}
            </nav>
          )}
        </div>
      </div>
    </article>
  );
}
