import Link from "next/link";

import { BookCover } from "@/components/BookCover";
import { formatDate } from "@/lib/book-display";
import { ReviewPostCard, type ReviewPost } from "./ReviewFeed";
import type { friendActivityFeed } from "@/lib/friend-feed";
import type { FeedEventRef } from "@/lib/feed-interactions";
import { FeedInteractions, type Reaction, type Comment } from "./FeedInteractions";

type Feed = ReturnType<typeof friendActivityFeed>;
type Book = { id: string; title: string; author: string | null; cover_url: string | null };

const FILTERS = [
  ["all", "All activity"],
  ["started", "Started"],
  ["session", "Sessions"],
  ["finished", "Finished"],
] as const;
const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0])
    .join("")
    .toUpperCase();
const clock = (hhmm?: string | null) =>
  hhmm
    ? new Date(`2000-01-01T${hhmm}:00Z`).toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
        timeZone: "UTC",
      })
    : null;

/** Newest-first activity from you and accepted friends (legacy renderFriendsFeed). */
export function FeedView({
  feed,
  books,
  type,
  limit,
  reviews,
  interactions,
  viewerId,
  allowedOwners = [],
}: {
  feed: Feed;
  books: Map<string, Book>;
  type: string;
  limit: number;
  reviews?: { error: boolean; total: number; posts: ReviewPost[] } | null;
  interactions?: { reactions: Reaction[]; comments: Comment[]; error: boolean };
  viewerId?: string;
  allowedOwners?: string[];
}) {
  const total = (type === "reviews" ? 0 : feed.total) + (reviews?.total ?? 0);
  const stream = [
    ...(type === "reviews" ? [] : feed.events).map((event) => ({
      type: "activity" as const,
      date: event.date,
      time: event.localTime ?? "",
      event,
    })),
    ...(reviews?.posts ?? []).map((post) => ({
      type: "review" as const,
      date: post.date,
      time: post.time,
      post,
    })),
  ]
    .sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time))
    .slice(0, limit);
  return (
    <>
      <div className="eyebrow">Your reading community</div>
      <h1 className="heading">Reading Activity</h1>
      <p className="subtitle">
        Your reading updates and those of accepted friends, together in one feed.
      </p>
      <div className="friends-feed-wrap">
        <div className="feed-intro">
          <div>
            <h2 className="section-title">You &amp; your friends</h2>
            <p className="section-sub">
              Newest activity first · Includes your own books and accepted friends
            </p>
          </div>
          <div className="feed-counts">
            <span>
              <strong>{feed.fullShareCount}</strong> Friends
            </span>
            <span>
              <strong>{total}</strong> {type === "all" ? "Activities" : "Matches"}
            </span>
          </div>
        </div>
        <div className="feed-filter-tabs" role="group" aria-label="Filter friend activity">
          {FILTERS.map(([value, label]) => (
            <Link
              key={value}
              href={`/friends?type=${value}`}
              className={`feed-filter ${type === value ? "active" : ""}`}
              aria-current={type === value ? "true" : undefined}
              scroll={false}
            >
              {label}
            </Link>
          ))}
          <Link
            href="/friends?type=reviews"
            className={`feed-filter ${type === "reviews" ? "active" : ""}`}
            aria-current={type === "reviews" ? "true" : undefined}
          >
            Reviews
          </Link>
        </div>
        {reviews?.error && <p role="alert">Could not load shared reviews.</p>}
        {interactions?.error && <p className="notice" role="status">Reactions and comments are unavailable. Apply the Batch 06 feed-interactions migration locally, then verify permissions with two accepted friends.</p>}
        {stream.length ? (
          <>
            <div className="feed-events">
              {stream.map((item, i) => {
                const dayBreak = i === 0 || item.date !== stream[i - 1].date;
                if (item.type === "review")
                  return (
                    <div key={`review:${item.post.book.id}`}>
                      {dayBreak && (
                        <h3 className="feed-day-heading">
                          <span>{formatDate(item.date)}</span>
                        </h3>
                      )}
                      <ReviewPostCard post={item.post} />
                      {!interactions?.error && allowedOwners.includes(item.post.review.user_id) &&
                        <FeedInteractions reference={{
                          eventKey: `review:${item.post.book.id}:1`, ownerId: item.post.review.user_id,
                          bookId: item.post.book.id, kind: "review", readNumber: 1, sessionId: null,
                        }} me={viewerId ?? ""} allowed={true}
                        reactions={interactions?.reactions.filter(r => r.event_key === `review:${item.post.book.id}:1`) ?? []}
                        comments={interactions?.comments.filter(c => c.event_key === `review:${item.post.book.id}:1`) ?? []}/>
                      }
                    </div>
                  );
                const e = item.event;
                const word =
                  e.kind === "started" ? "started" : e.kind === "finished" ? "finished" : "session";
                const kindName =
                  e.kind === "started"
                    ? "Started a book"
                    : e.kind === "finished"
                      ? "Finished a book"
                      : "Reading session";
                const reread = (e.readNumber ?? 1) > 1;
                const minutes = Math.round(e.minutes ?? 0);
                const detail =
                  e.kind === "started" ? (
                    reread ? (
                      "started rereading"
                    ) : (
                      "started reading"
                    )
                  ) : e.kind === "finished" ? (
                    reread ? (
                      "finished a reread of"
                    ) : (
                      "finished reading"
                    )
                  ) : (
                    <>
                      {e.mode === "audiobook"
                        ? "listened"
                        : e.mode === "read_listen"
                          ? "read & listened"
                          : "read"}{" "}
                      for <strong>{minutes} minutes</strong>
                    </>
                  );
                const book = e.bookId ? books.get(e.bookId) : undefined;
                const time = clock(e.localTime);
                return (
                  <div key={e.id || `${e.kind}-${e.bookId}-${e.date}-${i}`} >
                    {dayBreak && (
                      <h3 className="feed-day-heading">
                        <span>{formatDate(e.date)}</span>
                      </h3>
                    )}
                    <article
                      className={`feed-event feed-post kind-${word} ${e.isOwn ? "feed-self" : ""}`}
                    >
                      <header className="feed-post-header">
                        <span className="feed-avatar" aria-hidden="true">
                          {initials(e.readerName)}
                        </span>
                        <div className="feed-post-byline">
                          <strong>
                            {e.readerName}
                            {e.isOwn && <span className="feed-you-tag"> You</span>}
                          </strong>
                          <span>{detail}</span>
                        </div>
                        <time dateTime={e.date + (e.localTime ? `T${e.localTime}` : "")}>
                          {formatDate(e.date)}
                          {time && <span className="feed-clock">{time}</span>}
                        </time>
                      </header>
                      <Link
                        href={`/books/${e.bookId}`}
                        className="feed-book"
                        aria-label={`View ${e.title} in ${e.readerName}'s library`}
                      >
                        {book && (
                          <BookCover
                            title={book.title}
                            author={book.author}
                            coverUrl={book.cover_url} bookId={book.id}
                            size="small"
                          />
                        )}
                        <span className="feed-book-info">
                          <small className="feed-book-eyebrow">{kindName}</small>
                          <strong>{e.title}</strong>
                          <small>{e.author || "Author not recorded"}</small>
                        </span>
                        <span className="feed-open" aria-hidden="true">
                          ›
                        </span>
                      </Link>
                      <footer className="feed-post-footer">
                        <span className={`feed-kind-pill ${word}`}>{kindName}</span>
                        {reread && (
                          <span className="feed-pass">Reread #{(e.readNumber ?? 1) - 1}</span>
                        )}
                        {e.kind === "finished" && Number.isFinite(e.rating) && (
                          <span className="feed-post-rating">
                            Current rating: <strong>{Number(e.rating).toFixed(2)} ★</strong>
                          </span>
                        )}
                      </footer>
                      {!interactions?.error && e.id && e.ownerId && e.bookId && allowedOwners.includes(e.ownerId) &&
                        (e.kind !== "session" || e.sessionId) &&
                        <FeedInteractions reference={{
                          eventKey: e.id, ownerId: e.ownerId, bookId: e.bookId, kind: e.kind,
                          readNumber: e.readNumber ?? 1, sessionId: e.kind === "session" ? e.sessionId || null : null,
                        } satisfies FeedEventRef} me={viewerId ?? ""} allowed={true}
                          reactions={interactions?.reactions.filter(r => r.event_key === e.id) ?? []}
                          comments={interactions?.comments.filter(c => c.event_key === e.id) ?? []}/>
                      }
                    </article>
                  </div>
                );
              })}
            </div>
            {total > stream.length && limit < 600 && (
              <Link
                className="btn block feed-more"
                href={`/friends?type=${type}&limit=${limit + 30}`}
                scroll={false}
              >
                Show older activity ({total - stream.length} more)
              </Link>
            )}
          </>
        ) : (
          <div className="feed-empty">
            <strong>
              {type === "all" ? "No shared reading activity yet" : "No events match this filter"}
            </strong>
            <p>
              {feed.fullShareCount
                ? "Try a different filter, or log a new reading session."
                : "Log a reading session or exchange a friend code in Settings; requests must be accepted."}
            </p>
          </div>
        )}
        <p className="feed-privacy">
          Friends&apos; notes and private logs are never shown. Ratings next to finished books are
          the current rating, not necessarily the rating when the book was finished.
        </p>
      </div>
    </>
  );
}
