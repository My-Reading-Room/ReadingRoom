import type { Metadata } from "next";
import Link from "next/link";

import { SelectNav } from "@/components/SelectNav";
import { getFriendsData } from "@/data/friends";
import { readFeedInteractions } from "@/data/feed-interactions";
import { isAcceptedFriend } from "@/lib/friendship";
import { buildFriendComparison } from "@/lib/friend-comparison";
import { friendActivityFeed, type FeedEventKind } from "@/lib/friend-feed";
import { periodSpec } from "@/lib/insights-period";
import { localToday } from "@/utils/local-today";

import { Competitions } from "../groups/Competitions";
import { loadFeedReviews } from "./ReviewFeed";
import { ComparisonBody } from "./ComparisonView";
import { FeedView } from "./FeedView";

export const metadata: Metadata = { title: "Friends" };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
const TYPES = ["all", "started", "session", "finished", "reviews"] as const;
const PERIODS = ["week", "month", "year"] as const;

/**
 * Activity feed and side-by-side comparison. Everything is computed here on
 * the server; friends' raw books and sessions never reach the browser.
 * Filters live in the URL: ?view=compare&friend=&period=&year=, ?type=&limit=.
 */
export default async function FriendsPage({ searchParams }: PageProps<"/friends">) {
  const params = await searchParams;
  const today = await localToday();
  const thisYear = Number(today.slice(0, 4));
  const view = one(params.view) === "compare" ? "compare" : "activity";
  const data = await getFriendsData(thisYear);

  const toggle = (
    <div className="segmented friends-view-toggle" role="group" aria-label="Friends sections">
      <Link
        href="/friends"
        className={`seg-btn ${view === "activity" ? "active" : ""}`}
        aria-current={view === "activity" ? "page" : undefined}
      >
        Activity feed
      </Link>
      <Link
        href="/friends?view=compare"
        className={`seg-btn ${view === "compare" ? "active" : ""}`}
        aria-current={view === "compare" ? "page" : undefined}
      >
        Compare friends
      </Link>
    </div>
  );

  if (view === "activity") {
    const type = TYPES.find((t) => t === one(params.type)) ?? "all";
    const limit = Math.min(600, Math.max(30, Math.floor(Number(one(params.limit)) || 30)));
    const feed = friendActivityFeed({
      viewerId: data.me,
      acceptedFriendIds: data.friendIds,
      profiles: data.profiles,
      books: data.books,
      sessions: data.sessions,
      today,
      limit,
      type: type === "reviews" ? "all" : (type as FeedEventKind | "all"),
    });
    // Only the covers of books that appear in this page of the feed.
    const ids = new Set(feed.events.map((e) => e.bookId));
    const books = new Map(
      data.books
        .filter((b) => ids.has(b.id))
        .map((b) => [b.id, { id: b.id, title: b.title, author: b.author, cover_url: b.cover_url }]),
    );
    const reviews =
      type === "all" || type === "reviews"
        ? await loadFeedReviews(data.books, data.profiles, limit)
        : null;
    const allowedOwners = [...new Set([
      ...feed.events.map(e => e.ownerId), ...(reviews?.posts ?? []).map(p => p.review.user_id),
    ].filter((id): id is string => Boolean(id)))].filter(
      owner => isAcceptedFriend(data.me, owner, data.friendIds),
    );
    const interactionKeys = [
      ...feed.events.filter(e => e.ownerId && allowedOwners.includes(e.ownerId)).map(e => e.id),
      ...(reviews?.posts ?? []).filter(p => allowedOwners.includes(p.review.user_id))
        .map(p => `review:${p.book.id}:1`),
    ];
    const interactions = await readFeedInteractions(interactionKeys);
    return (
      <>
        {toggle}
        <FeedView feed={feed} books={books} type={type} limit={limit} reviews={reviews}
          interactions={interactions} viewerId={data.me} allowedOwners={allowedOwners} />
      </>
    );
  }

  const friends = data.friends;
  const nameOf = (id: string) => friends.find((f) => f.other_id === id)?.display_name || "Reader";
  if (!friends.length) {
    return <>{toggle}
      <div className="eyebrow">Reading together</div><h1 className="heading">Compare friends</h1>
      <p className="subtitle">Compare reading habits with friends who accepted your request.</p>
      <div className="card feed-empty"><strong>No accepted friends yet</strong>
        <p>Exchange friend invitation codes and accept requests in <Link href="/settings">Settings</Link> to get started.</p>
      </div><Competitions error={one(params.error)} />
    </>;
  }
  const friendId = friends.find((f) => f.other_id === one(params.friend))?.other_id ?? friends[0].other_id;
  const periodKind = PERIODS.find((p) => p === one(params.period)) ?? "year";
  const yearParam = Math.floor(Number(one(params.year)));
  const year = yearParam >= thisYear - 6 && yearParam <= thisYear ? yearParam : thisYear;
  const spec = periodSpec(periodKind, today, periodKind === "year" ? year : thisYear);
  const comparison = buildFriendComparison({
    viewerId: data.me,
    friendId,
    acceptedFriendIds: data.friendIds,
    profiles: data.profiles,
    books: data.books,
    sessions: data.sessions,
    goals: data.goals,
    goalHistory: data.goalHistory,
    summaries: data.summaries,
    period: {
      mode: periodKind,
      start: spec.start,
      end: spec.end,
      today,
      year: spec.year,
      label: spec.label,
    },
  });
  const href = (over: Record<string, string | number>) => {
    const q = new URLSearchParams({
      view: "compare",
      friend: friendId,
      period: periodKind,
      year: String(year),
    });
    for (const [k, v] of Object.entries(over)) q.set(k, String(v));
    return `/friends?${q}`;
  };
  const friendName =
    comparison.access === "none" ? "Friend" : comparison.friend.display_name || "Friend";

  return (
    <>
      {toggle}
      <div className="eyebrow">Reading together</div>
      <h1 className="heading">Friend Comparison</h1>
      <p className="subtitle">
        Your library, reading speed, daily routines, ratings and book interests — compared side by
        side.
      </p>
      <div className="card compare-filters">
        <div className="formfield">
          <label htmlFor="compare-friend">Compare yourself with</label>
          <SelectNav
            id="compare-friend"
            value={href({ friend: friendId })}
            options={friends.map((s) => ({
              href: href({ friend: s.other_id }),
              text: nameOf(s.other_id),
            }))}
          />
        </div>
        <div className="formfield">
          <label>Time period</label>
          <div className="segmented compare-period-toggle">
            {([ ["week", "This week"], ["month", "This month"], ["year", "This year"] ] as const).map(([id,label]) => (
              <Link key={id} href={href({ period: id })} className={`seg-btn ${periodKind === id ? "active" : ""}`} scroll={false}>{label}</Link>
            ))}
          </div>
        </div>
        {periodKind === "year" && (
          <div className="formfield">
            <label htmlFor="compare-year">Year</label>
            <SelectNav
              id="compare-year"
              value={href({ year })}
              options={Array.from({ length: 7 }, (_, i) => thisYear - i).map((y) => ({
                href: href({ year: y }),
                text: String(y),
              }))}
            />
          </div>
        )}
      </div>
      <div className="compare-names">
        <span>
          <i className="compare-person you" />
          You
        </span>
        <span>
          <i className="compare-person friend" />
          {friendName}
        </span>
        <span className="compare-access">
          Accepted friend
        </span>
        <Link className="btn sm" href={`/friends/${friendId}`}>
          Open {friendName}&apos;s profile →
        </Link>
      </div>
      <Competitions friend={friendId} error={one(params.error)} />
      <ComparisonBody result={comparison} />
    </>
  );
}
