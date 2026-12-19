import type { Metadata } from "next";
import Link from "next/link";

import { SelectNav } from "@/components/SelectNav";
import { getChallengeBookChoices, getChallenges } from "@/data/challenges";
import { getFeedSocial } from "@/data/feed-social";
import { getFriendsData } from "@/data/friends";
import { getMyFriends } from "@/data/groups";
import { getReviewFeed } from "@/data/reviews";
import { buildFriendComparison } from "@/lib/friend-comparison";
import { friendActivityFeed, type FeedEventKind } from "@/lib/friend-feed";
import { periodSpec } from "@/lib/insights-period";
import { localToday } from "@/utils/local-today";
import { requireUser } from "@/utils/supabase/server";

import { ChallengesView } from "./ChallengesView";
import { ComparisonBody } from "./ComparisonView";
import { FeedView } from "./FeedView";
import { ReviewFeed } from "./ReviewFeed";

export const metadata: Metadata = { title: "Friends" };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
const TYPES = ["all", "started", "session", "finished"] as const;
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
  const requested = one(params.view);
  const view =
    requested === "compare" || requested === "reviews" || requested === "challenges"
      ? requested
      : "activity";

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
        href="/friends?view=reviews"
        className={`seg-btn ${view === "reviews" ? "active" : ""}`}
        aria-current={view === "reviews" ? "page" : undefined}
      >
        Reviews
      </Link>
      <Link
        href="/friends?view=challenges"
        className={`seg-btn ${view === "challenges" ? "active" : ""}`}
        aria-current={view === "challenges" ? "page" : undefined}
      >
        Challenges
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

  if (view === "reviews") {
    const [reviews, { claims }] = await Promise.all([getReviewFeed(100), requireUser()]);
    const social = await getFeedSocial(reviews.map((r) => r.book_id));
    return (
      <>
        {toggle}
        <ReviewFeed reviews={reviews} social={social} viewerId={claims.sub} />
      </>
    );
  }

  if (view === "challenges") {
    const [challenges, friends, books, { claims }] = await Promise.all([
      getChallenges(),
      getMyFriends(),
      getChallengeBookChoices(),
      requireUser(),
    ]);
    return (
      <>
        {toggle}
        <ChallengesView
          challenges={challenges}
          friends={friends}
          books={books}
          viewerId={claims.sub}
          thisYear={thisYear}
        />
      </>
    );
  }

  const data = await getFriendsData();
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
      type: type as FeedEventKind | "all",
    });
    // Only the covers of books that appear in this page of the feed.
    const ids = new Set(feed.events.map((e) => e.bookId));
    const books = new Map(
      data.books
        .filter((b) => ids.has(b.id))
        .map((b) => [b.id, { id: b.id, title: b.title, author: b.author, cover_url: b.cover_url }]),
    );
    const social = await getFeedSocial([...ids].filter((id): id is string => Boolean(id)));
    return (
      <>
        {toggle}
        <FeedView
          feed={feed}
          books={books}
          social={social}
          viewerId={data.me}
          type={type}
          limit={limit}
        />
      </>
    );
  }

  const friends = data.friends;
  const nameOf = (id: string) => friends.find((f) => f.other_id === id)?.display_name || "Reader";
  if (!friends.length) {
    return (
      <>
        {toggle}
        <div className="eyebrow">Reading together</div>
        <h1 className="heading">Compare friends</h1>
        <p className="subtitle">Compare what you read, how you read, and your reading habits.</p>
        <div className="card feed-empty">
          <strong>No friends yet</strong>
          <p>
            Exchange friend codes in <Link href="/settings">Settings</Link>. Once a request is
            accepted, you can compare your reading here.
          </p>
        </div>
      </>
    );
  }
  const friendId =
    friends.find((f) => f.other_id === one(params.friend))?.other_id ?? friends[0].other_id;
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
            options={friends.map((f) => ({
              href: href({ friend: f.other_id }),
              text: nameOf(f.other_id),
            }))}
          />
        </div>
        <div className="formfield">
          <label>Time period</label>
          <div className="segmented compare-period-toggle">
            {(
              [
                ["week", "This week"],
                ["month", "This month"],
                ["year", "This year"],
              ] as const
            ).map(([id, label]) => (
              <Link
                key={id}
                href={href({ period: id })}
                className={`seg-btn ${periodKind === id ? "active" : ""}`}
                scroll={false}
              >
                {label}
              </Link>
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
        <span className="compare-access">Friend</span>
        <Link className="btn sm" href={`/friends/${friendId}`}>
          Open {friendName}&apos;s profile →
        </Link>
      </div>
      <ComparisonBody result={comparison} />
    </>
  );
}
