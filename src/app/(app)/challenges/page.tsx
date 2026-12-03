import Link from "next/link";
import type { Metadata } from "next";

import { SelectNav } from "@/components/SelectNav";
import type { FriendRow } from "@/data/settings";
import { requireUser } from "@/utils/supabase/server";

import { Competitions } from "../groups/Competitions";

export const metadata: Metadata = { title: "Challenges" };

/** Dedicated challenge hub. Keep invitations and matchups separate from friend comparisons. */
export default async function ChallengesPage({ searchParams }: PageProps<"/challenges">) {
  const params = await searchParams;
  const { supabase } = await requireUser();
  const [friendships, bookGroups] = await Promise.all([
    supabase.rpc("my_friendships"),
    supabase.rpc("my_book_groups"),
  ]);
  const { data, error: friendshipError } = friendships;
  const groups = Array.isArray(bookGroups.data)
    ? (bookGroups.data as { id: string; name: string }[])
    : [];
  const friends = (Array.isArray(data) ? (data as FriendRow[]) : [])
    .filter((row) => row.state === "accepted")
    .sort((a, b) => a.display_name.localeCompare(b.display_name));
  const requested = typeof params.friend === "string" ? params.friend : undefined;
  // An incoming URL may not select a nonfriend or pending invitation.
  const friend = friends.find((row) => row.other_id === requested)?.other_id ?? friends[0]?.other_id;
  const error = typeof params.error === "string" ? params.error : undefined;

  return (
    <div className="community-page">
      <div className="community-intro">
        <div>
          <span className="community-kicker">The friendly competition</span>
          <h1 className="heading">Reading Challenges</h1>
          <p className="subtitle">
            Challenge an accepted friend, respond to invitations, follow live scores,
            and revisit your finished matchups — all in one place.
          </p>
        </div>
      </div>

      <section className="card compare-filters" aria-labelledby="challenge-friend-picker-title">
        <div>
          <h2 id="challenge-friend-picker-title">Start a head-to-head challenge</h2>
          <p className="community-muted">Choose an accepted friend, then set a goal and date range below.</p>
        </div>
        {friendshipError ? (
          <p className="notice error" role="alert">
            Friendships could not be loaded. Confirm the Batch 07 Supabase migration is applied.
          </p>
        ) : friends.length ? (
          <div className="formfield">
            <label htmlFor="challenge-friend">Challenge a friend</label>
            <SelectNav
              id="challenge-friend"
              value={`/challenges?friend=${encodeURIComponent(friend!)}`}
              options={friends.map((row) => ({
                href: `/challenges?friend=${encodeURIComponent(row.other_id)}`,
                text: row.display_name || "Reader",
              }))}
            />
          </div>
        ) : (
          <p>
            No accepted friends yet. <Link href="/settings">Invite a friend in Settings</Link>,
            then return here after they accept.
          </p>
        )}
      </section>

      <Competitions friend={friend} error={error} returnTo="challenges" />

      <section className="community-competitions" aria-labelledby="group-challenges-title">
        <div className="community-section-heading">
          <div>
            <span className="community-kicker">Read as a team</span>
            <h2 className="community-title" id="group-challenges-title">Group challenges</h2>
            <p className="community-muted">Open a reading circle to view its challenges and awards.</p>
          </div>
        </div>
        {bookGroups.error ? (
          <p className="notice error" role="alert">Could not load your reading groups.</p>
        ) : groups.length ? (
          <nav className="community-group-tabs" aria-label="Group challenges">
            {groups.map((group) => (
              <Link key={group.id} href={`/groups?group=${encodeURIComponent(group.id)}#community-challenges`} className="community-group-tab">
                {group.name}
              </Link>
            ))}
          </nav>
        ) : (
          <p className="community-muted">Not in a reading group yet? <Link href="/groups">Create or join a Book Group</Link> to take part in group challenges.</p>
        )}
      </section>

      <p className="community-footnote">
        Comparing reading habits rather than competing? Visit <Link href="/friends?view=compare">Compare Friends</Link>.
      </p>
    </div>
  );
}
