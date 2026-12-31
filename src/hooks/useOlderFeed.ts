"use client";

import { useState } from "react";

import type { FeedPage, FeedType } from "@/data/feed";

/**
 * "Show older" for a feed: fetches the next page from /api/feed after the
 * last cursor and keeps every page loaded so far. `groupId` switches from the
 * friends feed to a group's activity.
 */
export function useOlderFeed({
  firstCursor,
  type,
  groupId,
}: {
  firstCursor: string | null;
  type: FeedType;
  groupId?: string;
}) {
  const [pages, setPages] = useState<FeedPage[]>([]);
  const [cursor, setCursor] = useState(firstCursor);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadOlder() {
    if (!cursor || loading) return;
    setLoading(true);
    setError(null);
    try {
      const query = new URLSearchParams({ cursor, type });
      if (groupId) query.set("group", groupId);
      const res = await fetch(`/api/feed?${query}`, { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(typeof body?.message === "string" ? body.message : "");
      const page = body as FeedPage;
      setPages((prev) => [...prev, page]);
      setCursor(page.nextCursor);
    } catch (e) {
      setError(
        e instanceof Error && e.message
          ? e.message
          : "Older activity couldn't be loaded. Try again.",
      );
    } finally {
      setLoading(false);
    }
  }

  return { pages, hasMore: Boolean(cursor), loading, error, loadOlder };
}
