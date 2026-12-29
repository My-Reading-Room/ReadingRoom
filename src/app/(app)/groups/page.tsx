import type { Metadata } from "next";
import Link from "next/link";

import { getMyFriends, getMyGroups } from "@/data/groups";
import { numberInWords } from "@/lib/today";
import { requireUser } from "@/utils/supabase/server";

import { CreateGroupForm } from "./GroupForms";

export const metadata: Metadata = { title: "Groups" };

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Your reading groups and a form to start one. The owner adds people from
 * their friends; members see each other's reading in the group, nothing more.
 */
export default async function GroupsPage() {
  const [groups, friends, { claims }] = await Promise.all([
    getMyGroups(),
    getMyFriends(),
    requireUser(),
  ]);
  // Owners who aren't your friends (you joined through someone else) stay unnamed.
  const friendName = new Map(friends.map((f) => [f.id, f.name]));
  const startedBy = (ownerId: string) =>
    ownerId === claims.sub ? "you" : (friendName.get(ownerId) ?? "another member");

  return (
    <div className="groups-page">
      <header className="insights-head">
        <h1 className="page-title">Reading together</h1>
      </header>
      <div className="groups-layout">
        <section aria-label="Your groups" className="groups-list">
          {groups.length === 0 ? (
            <div className="groups-empty">
              <strong>You&apos;re not in any groups yet</strong>
              <p>Start one, or ask a friend to add you to theirs.</p>
            </div>
          ) : (
            <ul>
              {groups.map((g) => (
                <li key={g.id}>
                  <Link href={`/groups/${g.id}`} className="groups-name">
                    {g.name}
                  </Link>
                  <p>
                    {capital(numberInWords(g.member_count))}{" "}
                    {g.member_count === 1 ? "member" : "members"}, started by{" "}
                    {startedBy(g.owner_id)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
        <aside className="groups-start" aria-labelledby="groups-start-title">
          <h2 id="groups-start-title">Start a group</h2>
          <CreateGroupForm />
          <p className="friends-muted">
            You can add people from your friends once it is made. Members see each other&apos;s
            reading, but not each other&apos;s libraries, notes or private reviews.
          </p>
        </aside>
      </div>
    </div>
  );
}
