import type { Metadata } from "next";
import Link from "next/link";

import { BookCover } from "@/components/BookCover";
import { getBookDetail } from "@/data/books";
import { formatDate, formatRating, statusText } from "@/lib/book-display";
import { seriesMetadata } from "@/lib/series-insights";

import { BookJournal, BookPlan, BookReview, SharedJournal } from "./ReviewAndJournal";

import { EditionSwitch } from "./EditionSwitch";
import { BookActions } from "./BookActions";
import { BookEditForm } from "./BookEditForm";
import { MetadataLookupCard } from "./MetadataLookupCard";
import { SeriesLookupCard } from "./SeriesLookupCard";
import { ReadHistoryCard, ReadingDaysCard, SpeedCard } from "./BookInsights";
import { BookModeChart } from "./BookModeChart";
import { ReadHistoryEditor } from "./ReadHistoryEditor";
import { RereadComparisonCard } from "@/components/RereadComparisonCard";
import { readingPassMetrics, readingPasses } from "@/lib/reading-history";
import { localToday } from "@/utils/local-today";
import { getManualMetadataProvenance } from "@/lib/manual-metadata-provenance";

export async function generateMetadata({ params }: PageProps<"/books/[id]">): Promise<Metadata> {
  const { book } = await getBookDetail((await params).id);
  return { title: book.title };
}

const formatMinutes = (minutes: number) =>
  minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`;

const TABS = ["details", "history", "review", "journal", "plan"] as const;
type Tab = (typeof TABS)[number];

export default async function BookPage({ params, searchParams }: PageProps<"/books/[id]">) {
  const { book, editable, sessions } = await getBookDetail((await params).id);
  const query = await searchParams;
  const requested = query.tab;
  const tabs: readonly Tab[] = editable ? TABS : TABS.filter((t) => t !== "plan");
  const tab: Tab = tabs.includes(requested as Tab) ? (requested as Tab) : "details";
  const passCount = readingPasses(book).length;
  const today = await localToday();
  const manualMetadata = editable ? await getManualMetadataProvenance(book.id) : null;
  const passMetrics = readingPassMetrics(book, sessions, { today });
  const minutes = sessions.reduce(
    (n, s) => n + (s.duration_minutes > 0 ? s.duration_minutes : 0),
    0,
  );
  const pages = sessions.reduce(
    (n, s) => n + (s.pages_read && s.pages_read > 0 ? s.pages_read : 0),
    0,
  );
  const estimated = sessions.filter((s) => s.estimated_pages != null);
  const audioPages = sessions
    .filter((s) => s.activity_mode === "audiobook")
    .reduce((n, s) => n + (s.pages_read && s.pages_read > 0 ? s.pages_read : 0), 0);
  const series = seriesMetadata(book);

  return (
    <article className="book-detail">
      <Link href="/library" className="back-link">
        ← My Library
      </Link>
      <div className="detail-top">
        <BookCover title={book.title} author={book.author} coverUrl={book.cover_url} bookId={book.id} size="large" />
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
          </div>
          <div className="detail-pills">
            <span className={`status-pill ${book.status}`}>{statusText(book.status)}</span>
            {book.favorite && <span className="heart"> ♥</span>}
          </div>
          <div className="tiny">
            {sessions.length} reading sessions · {formatMinutes(minutes)} total
            {sessions.some((s) => s.pages_read != null) ? ` · ${pages} tracked pages` : ""}
            {estimated.length
              ? ` · ~${estimated.reduce((sum, s) => sum + (s.estimated_pages ?? 0), 0)} estimated pages`
              : ""}
            progressed ({audioPages} audiobook equivalents){book.asin ? ` · ASIN ${book.asin}` : ""}
          </div>
        </div>
      </div>

      <nav className="segmented book-tabs" aria-label="Book sections">
        {tabs.map((id) => (
          <Link
            key={id}
            href={id === "details" ? `/books/${book.id}` : `/books/${book.id}?tab=${id}`}
            className={`seg-btn ${tab === id ? "active" : ""}`}
            aria-current={tab === id ? "page" : undefined}
            replace
            scroll={false}
          >
            {id === "details"
              ? "Book details"
              : id === "history"
                  ? `Read history (${passCount})`
                  : id === "review"
                    ? editable
                      ? "Write a review"
                      : "Review"
                    : id === "journal"
                      ? editable
                        ? "Reading journal"
                        : "Shared journal"
                      : "Pace planner"}
          </Link>
        ))}
      </nav>

      {tab === "history" ? (
        <>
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
          {editable && (
            <div className="toolbar">
              <Link className="btn sm" href={`/log/history?book=${book.id}&period=all`}>
                View all logged sessions for this book →
              </Link>
            </div>
          )}
          <ReadHistoryEditor
            key={book.updated_at}
            book={book}
            sessions={sessions}
            editable={editable}
          />
        </>
      ) : tab !== "details" ? null : editable ? (
        <>
          <BookActions
            bookId={book.id}
            title={book.title}
            favorite={book.favorite}
            canReread={["finished", "dnf"].includes(book.status)}
          />
          <div className="book-insights">
            <MetadataLookupCard book={book} />
            <SeriesLookupCard book={book} />
          </div>
          <EditionSwitch
            book={{
              id: book.id,
              title: book.title,
              author: book.author,
              work_key: book.work_key,
              current_page: book.current_page,
              isbn: book.isbn,
            }}
          />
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
          <BookModeChart book={book} sessions={sessions} />
        </section>
      )}

      {typeof query.error === "string" && (
        <p className="notice error" role="alert">
          {query.error}
        </p>
      )}
      {typeof query.saved === "string" && (
        <p className="notice" role="status">
          {query.saved}
        </p>
      )}
      {tab === "review" && <BookReview book={book} editable={editable} />}
      {tab === "journal" && editable && (
        <BookJournal
          book={book}
          sessions={sessions}
          today={today}
          query={typeof query.q === "string" ? query.q : ""}
        />
      )}
      {tab === "journal" && !editable && <SharedJournal book={book} />}
      {tab === "plan" && editable && <BookPlan book={book} sessions={sessions} today={today} />}

      {tab === "details" && (
        <div className="book-insights">
          {editable && manualMetadata && (
            <section className="card soft">
              <h3 className="small-title">Automatically added book details</h3>
              {manualMetadata.genres && <p className="tiny">Genres: {manualMetadata.genres}</p>}
              {manualMetadata.series && <p className="tiny">Series: {manualMetadata.series}</p>}
              <p className="tiny">Review and correct any suggested values in Edit book. Manually entered values are preserved.</p>
            </section>
          )}
          {editable && sessions.length > 0 && (
            <section className="card soft">
              <div className="toolbar">
                <h3 className="small-title">Recent reading sessions</h3>
                <Link className="btn sm" href={`/log/history?book=${book.id}&period=all`}>
                  All sessions
                </Link>
              </div>
              <p className="tiny">Correct an older log without deleting and re-entering it.</p>
              {[...sessions]
                .sort((a, b) => b.session_date.localeCompare(a.session_date) ||
                  b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id))
                .slice(0, 5)
                .map((session) => (
                  <div key={session.id} className="toolbar">
                    <span className="tiny">{formatDate(session.session_date)} · {session.duration_minutes} min
                      {session.end_page != null ? ` · page ${session.end_page}` : ""}
                      {session.read_number > 1 ? ` · Reread #${session.read_number - 1}` : ""}
                    </span>
                    <Link className="btn sm" href={`/log?book=${book.id}&date=${session.session_date}&edit=${session.id}`}>
                      Edit session
                    </Link>
                  </div>
                ))}
            </section>
          )}
          <ReadHistoryCard book={book} />
          <ReadingDaysCard book={book} sessions={sessions} today={today} />
          <SpeedCard sessions={sessions} />
          <BookModeChart book={book} sessions={sessions} />
        </div>
      )}
    </article>
  );
}
