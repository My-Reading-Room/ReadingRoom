"use client";

import { FeedEventList } from "@/components/FeedEventList";
import type { FeedType } from "@/data/feed";
import { useOlderFeed } from "@/hooks/useOlderFeed";

/**
 * Older feed pages, added below the first page on "Show older" without
 * reloading. Renders nothing extra when the first page was the last.
 */
export function OlderFeed({
  firstCursor,
  lastDate,
  type,
  groupId,
  viewerId,
  openIds,
}: {
  firstCursor: string | null;
  /** The first page's last day, so its heading isn't repeated. */
  lastDate: string | null;
  type: FeedType;
  groupId?: string;
  viewerId: string;
  /** Readers whose book pages the viewer may open. */
  openIds: string[];
}) {
  const { pages, hasMore, loading, error, loadOlder } = useOlderFeed({
    firstCursor,
    type,
    groupId,
  });
  const canOpen = new Set(openIds);
  return (
    <>
      {pages.map((page, i) => (
        <FeedEventList
          key={i}
          events={page.events}
          books={new Map(page.books.map((b) => [b.id, b]))}
          social={new Map(page.social)}
          viewerId={viewerId}
          canOpen={(e) => Boolean(e.ownerId && canOpen.has(e.ownerId))}
          continuesFrom={(i ? pages[i - 1].events.at(-1)?.date : lastDate) ?? null}
        />
      ))}
      {hasMore && (
        <button
          type="button"
          className="btn block feed-more"
          onClick={loadOlder}
          disabled={loading}
          aria-busy={loading || undefined}
        >
          {loading ? "Loading older activity…" : "Show older activity"}
        </button>
      )}
      <p className="sr-only" role="status">
        {pages.length && !loading
          ? `${pages.at(-1)!.events.length} older updates added.${hasMore ? "" : " That's everything."}`
          : ""}
      </p>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
