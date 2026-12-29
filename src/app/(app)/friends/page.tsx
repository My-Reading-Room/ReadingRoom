import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { Avatar } from "@/components/Avatar";
import { getFeedSocial } from "@/data/feed-social";
import { getFriendsData } from "@/data/friends";
import { friendActivityFeed, type FeedEventKind } from "@/lib/friend-feed";
import { localToday } from "@/utils/local-today";

import { FeedView } from "./FeedView";
import { FriendsHeader } from "./FriendsNav";

export const metadata: Metadata = { title: "Friends" };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
const TYPES = ["all", "started", "session", "finished"] as const;
const SECTIONS = ["reviews", "challenges", "compare"];

/**
 * Friends › Activity: your reading and your friends' in one feed, with your
 * friends beside it. Everything is computed on the server; friends' raw books
 * and sessions never reach the browser. Filters: ?type=&limit=.
 */
export default async function FriendsPage({ searchParams }: PageProps<"/friends">) {
  const params = await searchParams;
  // Old ?view= addresses (bookmarks) open the section's own page, keeping other filters.
  const view = one(params.view);
  if (view && SECTIONS.includes(view)) {
    const rest = new URLSearchParams();
    for (const [k, v] of Object.entries(params))
      if (k !== "view" && typeof v === "string") rest.set(k, v);
    redirect(`/friends/${view}${rest.size ? `?${rest}` : ""}`);
  }
  const [today, data] = await Promise.all([localToday(), getFriendsData()]);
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
      <FriendsHeader title="What everyone is reading" />
      <div className="friends-layout">
        <FeedView
          feed={feed}
          books={books}
          social={social}
          viewerId={data.me}
          type={type}
          limit={limit}
        />
        <FriendsPanel data={data} />
      </div>
    </>
  );
}

type FriendsData = Awaited<ReturnType<typeof getFriendsData>>;

/** Each accepted friend with their animal, what they are reading, and where to look closer. */
function FriendsPanel({ data }: { data: FriendsData }) {
  return (
    <aside className="friends-panel" aria-labelledby="friends-panel-title">
      <h2 id="friends-panel-title">Your friends</h2>
      {data.friends.length ? (
        <ul>
          {data.friends.map((f) => {
            const reading = data.books.find(
              (b) => b.user_id === f.other_id && b.status === "reading",
            );
            return (
              <li key={f.other_id}>
                <Avatar name={f.display_name} avatar={f.avatar} size={48} />
                <div>
                  <strong>{f.display_name}</strong>
                  <p>{reading ? `Reading ${reading.title}` : "Nothing open right now"}</p>
                  <div className="friends-panel-links">
                    <Link className="btn-link" href={`/friends/${f.other_id}`}>
                      {f.display_name}&apos;s room
                    </Link>
                    <Link className="btn-link" href={`/friends/compare?friend=${f.other_id}`}>
                      Compare
                    </Link>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="friends-muted">No friends yet.</p>
      )}
      <div className="friends-invite">
        <p>
          <strong>Know another reader?</strong>
        </p>
        <p className="friends-muted">
          Swap a one-use code and you can see each other&apos;s reading. Requests wait for you in
          Settings.
        </p>
        <Link className="btn-link" href="/settings#friends">
          Get a friend code
        </Link>
      </div>
      <p className="friends-muted">Notes and private logs are never shown to friends.</p>
    </aside>
  );
}
