import type { Metadata } from "next";
import Link from "next/link";

import { sessionPageProgress } from "@/lib/insights-period";

import { BookCover } from "@/components/BookCover";
import { ReviewBody } from "@/components/ReviewBody";
import { getBookDetail } from "@/data/books";
import { getReadingPlan } from "@/data/reading-plans";
import { getMyShelves } from "@/data/reader-shelves";
import { getBookReview } from "@/data/reviews";
import { forecastFinish } from "@/lib/reading-plan";
import { formatDate, formatRating, statusText } from "@/lib/book-display";
import { seriesMetadata } from "@/lib/series-insights";

import { BookActions } from "./BookActions";
import { BookEditForm } from "./BookEditForm";
import { MetadataLookupCard } from "./MetadataLookupCard";
import { SeriesLookupCard } from "./SeriesLookupCard";
import { ReadHistoryCard, ReadingDaysCard, SpeedCard } from "./BookInsights";
import { ReadHistoryEditor } from "./ReadHistoryEditor";
import { BookShelves } from "./BookShelves";
import { EditionSwitch } from "./EditionSwitch";
import { PacePlanner } from "./PacePlanner";
import { ReviewEditor } from "./ReviewEditor";
import { RereadComparisonCard } from "@/components/RereadComparisonCard";
import { readingPassMetrics, readingPasses } from "@/lib/reading-history";
import { localToday } from "@/utils/local-today";

export async function generateMetadata({ params }: PageProps<"/books/[id]">): Promise<Metadata> {
  const { book } = await getBookDetail((await params).id);
  return { title: book.title };
}

const formatMinutes = (minutes: number) =>
  minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`;

const TABS = ["details", "history", "review"] as const;
const TAB_LABELS = { details: "Book details", history: "Read history", review: "Review" };
type Tab = (typeof TABS)[number];

export default async function BookPage({ params, searchParams }: PageProps<"/books/[id]">) {
  const { book, editable, sessions } = await getBookDetail((await params).id);
  const requested = (await searchParams).tab;
  const tab: Tab = TABS.includes(requested as Tab) ? (requested as Tab) : "details";
  const passCount = readingPasses(book).length;
  const today = await localToday();
  const passMetrics = readingPassMetrics(book, sessions, { today });
  const minutes = sessions.reduce(
    (n, s) => n + (s.duration_minutes > 0 ? s.duration_minutes : 0),
    0,
  );
  const pages = sessions.reduce((n, s) => n + sessionPageProgress(s).combined, 0);
  const audioPages = sessions
    .filter((s) => s.activity_mode === "audiobook")
    .reduce((n, s) => n + (s.pages_read && s.pages_read > 0 ? s.pages_read : 0), 0);
  const series = seriesMetadata(book);
  const review = tab === "review" ? await getBookReview(book.id) : null;
  const myShelves = tab === "details" && editable ? await getMyShelves() : null;
  // The planner is for your own book while you're reading it.
  const plan =
    tab === "details" && editable && book.status === "reading"
      ? await getReadingPlan(book.id)
      : null;

  return (
    <article className="book-detail">
      <Link href="/library" className="back-link">
        ← My Library
      </Link>
      <div className="detail-top">
        <BookCover title={book.title} author={book.author} coverUrl={book.cover_url} size="large" />
        <div className="book-blurb">
          <h1 className="heading">{book.title}</h1>
          <p className="subtitle">{book.author}</p>
          <div className="text-sm muted">
            {book.page_count ? `${book.page_count} pages · ` : ""}
            {book.edition_year || book.published_year || "Publication year unknown"}
            {book.isbn ? ` · ISBN ${book.isbn}` : ""}
          </div>
          <div className="tiny">
            {book.publisher || "Publisher not recorded"}
            {book.binding ? ` · ${book.binding}` : ""}
            {book.original_published_year
              ? ` · First published ${book.original_published_year}`
              : ""}
            {book.edition_key ? " · Matched edition" : " · Edition not verified"}
            {book.goodreads_book_id && (
              <>
                {" · "}
                <a
                  href={`https://www.goodreads.com/book/show/${encodeURIComponent(book.goodreads_book_id)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Goodreads ↗
                </a>
              </>
            )}
          </div>
          <div className="detail-pills">
            <span className={`status-pill ${book.status}`}>{statusText(book.status)}</span>
            {book.favorite && <span className="heart"> ♥</span>}
          </div>
          <div className="tiny">
            {sessions.length} reading sessions · {formatMinutes(minutes)} total · {pages} pages
            progressed ({audioPages} audiobook equivalents){book.asin ? ` · ASIN ${book.asin}` : ""}
          </div>
        </div>
      </div>

      <nav className="segmented book-tabs" aria-label="Book sections">
        {TABS.map((id) => (
          <Link
            key={id}
            href={id === "details" ? `/books/${book.id}` : `/books/${book.id}?tab=${id}`}
            className={`seg-btn ${tab === id ? "active" : ""}`}
            aria-current={tab === id ? "page" : undefined}
            replace
            scroll={false}
          >
            {id === "history" ? `${TAB_LABELS.history} (${passCount})` : TAB_LABELS[id]}
          </Link>
        ))}
      </nav>

      {tab === "review" ? (
        editable ? (
          <ReviewEditor bookId={book.id} rating={book.rating} review={review} />
        ) : review ? (
          <section className="card">
            <h2 className="section-title">Their review</h2>
            <ReviewBody body={review.body} spoiler={review.spoiler} rating={book.rating} />
          </section>
        ) : (
          <p className="notice">No shared review for this book.</p>
        )
      ) : tab === "history" ? (
        <>
          <p>
            <Link className="btn sm" href={`/log/history?book=${book.id}&period=all`}>
              All reading sessions for this book
            </Link>
          </p>
          {passMetrics.length > 1 && (
            <div className="card soft reread-section">
              <h3 className="small-title">Original vs reread · method &amp; time</h3>
              <p className="section-sub">
                Each reread is compared to your first pass using its own recorded sessions.
              </p>
              {passMetrics.slice(1).map((pass) => (
                <RereadComparisonCard key={pass.number} original={passMetrics[0]} reread={pass} />
              ))}
            </div>
          )}
          <ReadHistoryEditor
            key={book.updated_at}
            book={book}
            sessions={sessions}
            editable={editable}
          />
        </>
      ) : editable ? (
        <>
          {plan && (
            <PacePlanner
              bookId={book.id}
              plan={plan}
              forecast={forecastFinish(book, sessions, plan, today)}
              today={today}
            />
          )}
          {myShelves && (
            <BookShelves
              bookId={book.id}
              shelves={myShelves.shelves}
              onShelves={myShelves.shelvesByBook[book.id] ?? []}
            />
          )}
          <BookActions
            bookId={book.id}
            title={book.title}
            favorite={book.favorite}
            canReread={["finished", "dnf"].includes(book.status)}
          />
          <EditionSwitch book={book} />
          <div className="book-insights">
            <MetadataLookupCard book={book} />
            <SeriesLookupCard book={book} />
          </div>
          <BookEditForm key={book.updated_at} book={book} />
        </>
      ) : (
        <section className="card soft">
          <p className="text-sm">
            Personal rating: <strong>{formatRating(book.rating) ?? "Unrated"}</strong>
          </p>
          <p className="text-sm">
            Progress:{" "}
            <strong>
              {book.current_page || 0} of {book.page_count || "unknown"} pages
            </strong>
          </p>
          {series.series_name && (
            <p className="text-sm">
              Series: {series.series_name} #{series.series_number ?? "—"}
              {book.series_total ? ` of ${book.series_total}` : ""}
            </p>
          )}
          <p className="text-sm">
            Dates: {formatDate(book.started_on)} – {formatDate(book.finished_on)}
          </p>
          {book.notes && <p className="text-sm">Notes: {book.notes}</p>}
          <p className="tiny">Partner books are view-only.</p>
        </section>
      )}

      {tab === "details" && (
        <div className="book-insights">
          <ReadHistoryCard book={book} />
          <ReadingDaysCard book={book} sessions={sessions} today={today} />
          <SpeedCard sessions={sessions} />
        </div>
      )}
    </article>
  );
}
