import Link from "next/link";

import { FeedEventList, type FeedBook } from "@/components/FeedEventList";
import { LimitNote } from "@/components/LimitNote";
import type { FeedSocial } from "@/lib/feed-social";
import { FEED_PAGE, type friendActivityFeed } from "@/lib/friend-feed";
import { LIMIT_REASONS } from "@/lib/social-limits";

type Feed = ReturnType<typeof friendActivityFeed>;

const FILTERS = [
  ["all", "All activity"],
  ["started", "Started"],
  ["session", "Sessions"],
  ["finished", "Finished"],
] as const;
/** Newest-first activity from you and your accepted friends (legacy renderFriendsFeed). */
export function FeedView({
  feed,
  books,
  social,
  viewerId,
  type,
  limit,
}: {
  feed: Feed;
  books: Map<string, FeedBook>;
  /** Likes and comments by feedTargetKey. */
  social: Map<string, FeedSocial>;
  viewerId: string;
  type: string;
  limit: number;
}) {
  return (
    <>
      <p className="subtitle">Your reading updates and your friends&apos;, together in one feed.</p>
      <div className="friends-feed-wrap">
        <div className="feed-intro">
          <div>
            <h2 className="section-title">You &amp; your friends</h2>
            <p className="section-sub">
              Newest activity first · Includes your own books and your friends
            </p>
          </div>
          <div className="feed-counts">
            <span>
              <strong>{feed.friendCount}</strong> Friends
            </span>
            <span>
              <strong>{feed.total}</strong> {type === "all" ? "Activities" : "Matches"}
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
        </div>
        {feed.total ? (
          <>
            <FeedEventList events={feed.events} books={books} social={social} viewerId={viewerId} />
            {feed.hasMore && (
              <Link
                className="btn block feed-more"
                href={`/friends?type=${type}&limit=${limit + FEED_PAGE}`}
                scroll={false}
              >
                Show older activity ({feed.total - feed.events.length} more)
              </Link>
            )}
            {feed.capped && <LimitNote>{LIMIT_REASONS.feed}</LimitNote>}
          </>
        ) : (
          <div className="feed-empty">
            <strong>
              {type === "all" ? "No reading activity yet" : "No events match this filter"}
            </strong>
            <p>
              {feed.friendCount
                ? "Try a different filter, or log a new reading session."
                : "Log a reading session, or add a friend with a friend code in Settings."}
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
