import Link from "next/link";
import { requireUser } from "@/utils/supabase/server";
import { changeCommunity } from "./actions";
import { Competitions } from "./Competitions";
import { GroupHub } from "./GroupHub";
import { GroupTrophyShelf } from "./GroupTrophyShelf";

type Group = {
  id: string;
  name: string;
  description: string;
  owner_id: string;
  invite_code: string | null;
  members: { id: string; name: string }[];
};

export default async function GroupsPage({ searchParams }: PageProps<"/groups">) {
  const { supabase, claims } = await requireUser();
  const params = await searchParams;
  const { data, error } = await supabase.rpc("my_book_groups");
  const groups = Array.isArray(data) ? (data as unknown as Group[]) : [];
  const active = groups.find((g) => g.id === params.group) ?? groups[0];
  const owner = active?.owner_id === claims.sub;
  const members = active?.members ?? [];
  const form = (operation: string, label: string, person?: string) =>
    active && (
      <form action={changeCommunity}>
        <input type="hidden" name="area" value="group" />
        <input type="hidden" name="operation" value={operation} />
        <input type="hidden" name="id" value={active.id} />
        {person && <input type="hidden" name="person" value={person} />}
        <button className="btn sm">{label}</button>
      </form>
    );
  return (
    <div className="community-page">
      <div className="community-intro">
        <div>
          <span className="community-kicker">Your reading circle</span>
          <h1 className="heading">
            Book Groups<span className="community-title-flourish">.</span>
          </h1>
          <p className="subtitle">
            A shared corner for reading adventures, little victories, and people who love a good
            story.
          </p>
        </div>
        <div className="community-intro-art" aria-hidden="true">
          <span>✦</span>
          <span>▤</span>
          <span>✧</span>
        </div>
      </div>
      {(error || typeof params.error === "string") && (
        <p role="alert" className="notice error">
          {typeof params.error === "string" ? params.error : "Could not load groups."}
        </p>
      )}
      {groups.length > 0 && (
        <nav className="community-group-tabs" aria-label="Your reading groups">
          {groups.map((g) => (
            <Link
              className={`community-group-tab ${active?.id === g.id ? "active" : ""}`}
              aria-current={active?.id === g.id ? "page" : undefined}
              key={g.id}
              href={`/groups?group=${g.id}`}
            >
              <span aria-hidden="true">✦</span>
              {g.name}
              <span className="community-tab-count">{(g.members ?? []).length}</span>
            </Link>
          ))}
        </nav>
      )}
      <details className="community-onboarding" open={!groups.length}>
        <summary>
          <span aria-hidden="true">＋</span>{" "}
          {groups.length ? "Create or join another group" : "Get started with a reading group"}
        </summary>
        <div className="community-onboarding-grid">
          <form className="community-join-card" action={changeCommunity}>
            <div className="community-join-icon" aria-hidden="true">
              ✦
            </div>
            <h2>Create a reading circle</h2>
            <p>Bring your friends together. You manage invitations and group challenges.</p>
            <input type="hidden" name="area" value="group" />
            <input type="hidden" name="operation" value="create" />
            <label className="formfield">
              Group name
              <input
                className="input"
                name="label"
                maxLength={100}
                required
                placeholder="The Midnight Readers"
              />
            </label>
            <label className="formfield">
              A little about your group
              <textarea
                className="input"
                name="description"
                maxLength={1000}
                placeholder="What brings your readers together?"
              />
            </label>
            <button className="btn primary">
              Create my group <span aria-hidden="true">→</span>
            </button>
          </form>
          <form className="community-join-card" action={changeCommunity}>
            <div className="community-join-icon community-join-icon-gold" aria-hidden="true">
              ◈
            </div>
            <h2>Join the story</h2>
            <p>Already invited? Enter the private code your friend sent you.</p>
            <input type="hidden" name="area" value="group" />
            <input type="hidden" name="operation" value="join" />
            <label className="formfield">
              Group invitation code
              <input
                className="input"
                name="id"
                maxLength={36}
                required
                placeholder="Paste your invitation code"
              />
            </label>
            <button className="btn">
              Join this group <span aria-hidden="true">→</span>
            </button>
            <p className="community-muted">
              Being a member shares your name and challenge scores, not your private library or
              notes.
            </p>
          </form>
        </div>
      </details>
      {active ? (
        <>
          <section className="community-group-hero" aria-labelledby="community-active-name">
            <div className="community-group-hero-content">
              <span className="community-hero-eyebrow">
                <span aria-hidden="true">✧</span> Your private reading room
              </span>
              <h2 id="community-active-name">{active.name}</h2>
              <p>
                {active.description || "Good stories are even better when we share the excitement."}
              </p>
              <div className="community-hero-roster" aria-label={`${members.length} members`}>
                <div className="community-avatar-stack" aria-hidden="true">
                  {members.slice(0, 6).map((member, i) => (
                    <span
                      key={member.id}
                      className={`community-avatar community-avatar-${i % 4}`}
                      title={member.name}
                    >
                      {member.name.slice(0, 1).toUpperCase()}
                    </span>
                  ))}
                </div>
                <span>
                  {members.length} {members.length === 1 ? "reader" : "readers"} in the circle
                </span>
              </div>
              <a className="btn community-hero-cta" href="#community-challenges">
                Explore group challenges <span aria-hidden="true">↘</span>
              </a>
            </div>
            <div className="community-book-art" aria-hidden="true">
              <div className="community-book-one">
                <span>THE</span>
                <strong>READING</strong>
                <em>CIRCLE</em>
              </div>
              <div className="community-book-two">
                <span>STORIES</span>
                <strong>TOGETHER</strong>
                <span>✦</span>
              </div>
              <div className="community-book-three">
                <span>MORE</span>
                <strong>CHAPTERS</strong>
                <span>→</span>
              </div>
            </div>
          </section>
          <GroupHub
            groupId={active.id}
            owner={owner}
            userId={claims.sub}
            month={typeof params.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month)
              ? params.month
              : new Date().toISOString().slice(0, 7)}
          />
          <section className="community-roster-section" aria-labelledby="community-members-title">
            <div className="community-section-heading">
              <div>
                <span className="community-kicker">The people behind the pages</span>
                <h2 id="community-members-title" className="community-title">
                  Your reading circle
                </h2>
              </div>
              <span className="community-section-figure">{members.length} members</span>
            </div>
            <div className="community-roster">
              {members.map((member, i) => (
                <div className="community-member-card" key={member.id}>
                  <span
                    className={`community-avatar community-avatar-large community-avatar-${i % 4}`}
                    aria-hidden="true"
                  >
                    {member.name.slice(0, 1).toUpperCase()}
                  </span>
                  <div className="community-member-info">
                    <strong>{member.name}</strong>
                    <small>
                      {member.id === active.owner_id
                        ? "Circle host"
                        : member.id === claims.sub
                          ? "You"
                          : "Member"}
                    </small>
                  </div>
                  {member.id === active.owner_id && (
                    <span className="community-host-mark" title="Group host">
                      ✦
                    </span>
                  )}
                  {owner && member.id !== claims.sub && (
                    <details className="community-member-actions">
                      <summary aria-label={`Manage ${member.name}`}>•••</summary>
                      <div>
                        {form("transfer", "Make host", member.id)}
                        {form("remove", "Remove", member.id)}
                      </div>
                    </details>
                  )}
                </div>
              ))}
            </div>
          </section>
          <Competitions group={active.id} admin={owner} />
          <GroupTrophyShelf groupId={active.id} month={typeof params.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month)
            ? params.month
            : new Date().toISOString().slice(0, 7)} />
          <details className="community-settings">
            <summary>Group settings & invitations</summary>
            <div className="community-settings-content">
              {owner ? (
                <>
                  <p className="community-muted">
                    Share this code privately with people you would like to invite.
                  </p>
                  <div className="community-invite-code">
                    <span>Invite code</span>
                    <code className="reader-group-code">{active.invite_code}</code>
                  </div>
                  {form("rotate", "Rotate invitation code")}
                  <details className="community-danger-zone">
                    <summary>Delete this group</summary>
                    <p>
                      Deleting a group also deletes all its events and results. This cannot be
                      undone.
                    </p>
                    {form("delete", "Permanently delete group")}
                  </details>
                </>
              ) : (
                <>
                  <p className="community-muted">
                    Leaving removes you from future group events and standings.
                  </p>
                  {form("leave", "Leave group")}
                </>
              )}
            </div>
          </details>
        </>
      ) : (
        <div className="community-empty community-group-empty">
          <span aria-hidden="true" className="community-empty-icon">
            ▤
          </span>
          <h2>Every book group starts with a first reader.</h2>
          <p>Create your own circle or join a friend’s group to see your shared challenges here.</p>
        </div>
      )}
    </div>
  );
}
