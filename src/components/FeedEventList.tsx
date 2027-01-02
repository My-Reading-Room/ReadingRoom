import Link from "next/link";

import { Avatar } from "@/components/Avatar";
import { BookCover } from "@/components/BookCover";
import { FeedSocialBar } from "@/components/FeedSocialBar";
import { formatDate } from "@/lib/book-display";
import { EMPTY_SOCIAL, feedTargetKey, feedTargetOf, type FeedSocial } from "@/lib/feed-social";
import type { FeedEvent } from "@/lib/friend-feed";
import { Rating } from "./Rating";
import { Icon } from "./Icon";

export type FeedBook = {
  id: string;
  title: string;
  author: string | null;
  cover_url: string | null;
};

const clock = (hhmm?: string | null) =>
  hhmm
    ? new Date(`2000-01-01T${hhmm}:00Z`).toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
        timeZone: "UTC",
      })
    : null;

function BookLink({
  href,
  label,
  children,
}: {
  href: string | null;
  label: string;
  children: React.ReactNode;
}) {
  return href ? (
    <Link href={href} className="feed-book" aria-label={label}>
      {children}
    </Link>
  ) : (
    <div className="feed-book">{children}</div>
  );
}

/**
 * Feed events with day headings, likes and comments (the Friends feed and a
 * group's activity). `canOpen` says whose book pages the viewer may open; a
 * group member who isn't a friend shows without a link.
 */
export function FeedEventList({
  events,
  books,
  social,
  viewerId,
  canOpen = () => true,
  continuesFrom = null,
}: {
  events: FeedEvent[];
  books: Map<string, FeedBook>;
  /** Likes and comments by feedTargetKey. */
  social: Map<string, FeedSocial>;
  viewerId: string;
  canOpen?: (e: FeedEvent) => boolean;
  /** The day the list above ended on (an earlier page), so its heading isn't repeated. */
  continuesFrom?: string | null;
}) {
  return (
    <div className="feed-events">
      {events.map((e, i) => {
        const word = e.kind;
        const kindName =
          e.kind === "started"
            ? "Started a book"
            : e.kind === "finished"
              ? "Finished a book"
              : e.kind === "added"
                ? "Want to read"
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
          ) : e.kind === "added" ? (
            `added a book to ${e.isOwn ? "your" : "their"} shelf`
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
        const dayBreak = e.date !== (i === 0 ? continuesFrom : events[i - 1].date);
        const book = e.bookId ? books.get(e.bookId) : undefined;
        const time = clock(e.localTime);
        const target = feedTargetOf(e);
        return (
          <div key={`${e.kind}-${e.bookId}-${e.date}-${i}`}>
            {dayBreak && (
              <h3 className="feed-day-heading">
                <span>{formatDate(e.date)}</span>
              </h3>
            )}
            <article className={`feed-event feed-post kind-${word} ${e.isOwn ? "feed-self" : ""}`}>
              <header className="feed-post-header">
                <span className="feed-avatar">
                  <Avatar name={e.readerName} avatar={e.readerAvatar} size={40} />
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
              <BookLink
                href={canOpen(e) ? `/books/${e.bookId}` : null}
                label={`View ${e.title} in ${e.readerName}'s library`}
              >
                {book && (
                  <BookCover
                    title={book.title}
                    author={book.author}
                    coverUrl={book.cover_url}
                    size="small"
                  />
                )}
                <span className="feed-book-info">
                  <small className="feed-book-eyebrow">{kindName}</small>
                  <strong>{e.title}</strong>
                  <small>{e.author || "Author not recorded"}</small>
                </span>
                {canOpen(e) && (
                  <span className="feed-open" aria-hidden="true">
                    ›
                  </span>
                )}
              </BookLink>
              <footer className="feed-post-footer">
                <span className={`feed-kind-pill ${word}`}>
                  {e.kind === "finished" && <Icon name="finished" />}
                  {kindName}
                </span>
                {reread && <span className="feed-pass">Reread #{(e.readNumber ?? 1) - 1}</span>}
                {e.kind === "finished" && Number.isFinite(e.rating) && (
                  <span className="feed-post-rating">
                    Current rating:{" "}
                    <strong>
                      <Rating value={Number(e.rating)} />
                    </strong>
                  </span>
                )}
              </footer>
              {target && (
                <FeedSocialBar
                  target={target}
                  social={social.get(feedTargetKey(target)) ?? EMPTY_SOCIAL}
                  viewerId={viewerId}
                  ownItem={e.isOwn}
                />
              )}
            </article>
          </div>
        );
      })}
    </div>
  );
}
