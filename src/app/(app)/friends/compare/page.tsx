import type { Metadata } from "next";
import Link from "next/link";

import { SelectNav } from "@/components/SelectNav";
import { getFriendsData } from "@/data/friends";
import { buildFriendComparison } from "@/lib/friend-comparison";
import { periodSpec } from "@/lib/insights-period";
import { localToday } from "@/utils/local-today";

import { ComparisonBody } from "../ComparisonView";
import { FriendsHeader } from "../FriendsNav";

export const metadata: Metadata = { title: "Compare · Friends" };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
const PERIODS = ["week", "month", "year"] as const;

/**
 * Friends › Compare: you and one friend side by side, computed on the server
 * (their raw books and sessions never reach the browser).
 * Filters live in the URL: ?friend=&period=&year=.
 */
export default async function FriendsComparePage({ searchParams }: PageProps<"/friends/compare">) {
  const [params, today, data] = await Promise.all([searchParams, localToday(), getFriendsData()]);
  const thisYear = Number(today.slice(0, 4));
  const friends = data.friends;
  const nameOf = (id: string) => friends.find((f) => f.other_id === id)?.display_name || "Reader";
  if (!friends.length) {
    return (
      <>
        <FriendsHeader title="Compare" />
        <p className="subtitle">Compare what you read, how you read, and your reading habits.</p>
        <div className="card feed-empty">
          <strong>No friends yet</strong>
          <p>
            Add a friend in <Link href="/settings#friends">Settings</Link>, by email or with a
            friend code. Then you can compare your reading here.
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
      friend: friendId,
      period: periodKind,
      year: String(year),
    });
    for (const [k, v] of Object.entries(over)) q.set(k, String(v));
    return `/friends/compare?${q}`;
  };
  const friendName =
    comparison.access === "none" ? "Friend" : comparison.friend.display_name || "Friend";

  return (
    <>
      <FriendsHeader title={`You and ${friendName}`} />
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
