import Link from "next/link";

import { FeedEventList } from "@/components/FeedEventList";
import { OlderFeed } from "@/components/OlderFeed";
import type { FeedPage, FeedType } from "@/data/feed";

const FILTERS = [
  ["all", "All activity"],
  ["started", "Started"],
  ["session", "Sessions"],
  ["finished", "Finished"],
  ["added", "Added"],
] as const;
/**
 * Newest-first activity from you and your accepted friends: the first page
 * rendered here, older pages added by "Show older" (OlderFeed).
 */
export function FeedView({
  page,
  friendCount,
  viewerId,
  openIds,
  type,
}: {
  page: FeedPage;
  friendCount: number;
  viewerId: string;
  openIds: string[];
  type: FeedType;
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
              <strong>{friendCount}</strong> Friends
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
        {page.events.length ? (
          <>
            <FeedEventList
              events={page.events}
              books={new Map(page.books.map((b) => [b.id, b]))}
              social={new Map(page.social)}
              viewerId={viewerId}
            />
            <OlderFeed
              key={type}
              firstCursor={page.nextCursor}
              lastDate={page.events.at(-1)?.date ?? null}
              type={type}
              viewerId={viewerId}
              openIds={openIds}
            />
          </>
        ) : (
          <div className="feed-empty">
            <strong>
              {type === "all" ? "No reading activity yet" : "No events match this filter"}
            </strong>
            <p>
              {friendCount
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
