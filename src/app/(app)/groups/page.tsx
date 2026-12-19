import type { Metadata } from "next";
import Link from "next/link";

import { getMyGroups } from "@/data/groups";
import { requireUser } from "@/utils/supabase/server";

import { CreateGroupForm } from "./GroupForms";

export const metadata: Metadata = { title: "Groups" };

export default async function GroupsPage() {
  const [groups, { claims }] = await Promise.all([getMyGroups(), requireUser()]);
  return (
    <>
      <div className="eyebrow">Reading together</div>
      <h1 className="heading">Groups</h1>
      <p className="subtitle">
        A group shares its members&apos; reading activity and has its own posts. The owner adds
        people from their friends; members see each other&apos;s activity in the group, but not each
        other&apos;s libraries or notes.
      </p>
      <section className="card">
        <h2 className="section-title">Start a group</h2>
        <CreateGroupForm />
      </section>
      {groups.length === 0 ? (
        <div className="card feed-empty">
          <strong>You&apos;re not in any groups yet</strong>
          <p>Start one above, or ask a friend to add you to theirs.</p>
        </div>
      ) : (
        <ul className="group-list">
          {groups.map((g) => (
            <li key={g.id} className="card group-row">
              <Link href={`/groups/${g.id}`}>
                <strong>{g.name}</strong>
              </Link>
              <span className="tiny">
                {g.member_count} {g.member_count === 1 ? "member" : "members"}
                {g.owner_id === claims.sub && " · You own this group"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
