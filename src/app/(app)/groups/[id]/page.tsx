import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Avatar } from "@/components/Avatar";
import { FeedEventList, type FeedBook } from "@/components/FeedEventList";
import { FeedSocialBar } from "@/components/FeedSocialBar";
import { getFeedSocial } from "@/data/feed-social";
import { getGroup, getGroupActivity, getGroupPosts, getMyFriends } from "@/data/groups";
import { formatDate } from "@/lib/book-display";
import { EMPTY_SOCIAL, feedTargetKey } from "@/lib/feed-social";
import { LimitNote } from "@/components/LimitNote";
import { FEED_PAGE, feedLimit, friendActivityFeed } from "@/lib/friend-feed";
import { GROUP_MEMBER_LIMIT, LIMIT_REASONS } from "@/lib/social-limits";
import { localDateOf, localToday } from "@/utils/local-today";
import { requireUser } from "@/utils/supabase/server";

import {
  AddMemberForm,
  DeletePostButton,
  GroupSettings,
  PostComposer,
  RemoveMemberButton,
} from "../GroupForms";

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export async function generateMetadata({ params }: PageProps<"/groups/[id]">): Promise<Metadata> {
  const group = await getGroup((await params).id);
  return { title: group?.name ?? "Group" };
}

/**
 * A group: members, posts, and members' reading activity. ?view=activity
 * switches to activity; ?limit= pages it.
 */
export default async function GroupPage({ params, searchParams }: PageProps<"/groups/[id]">) {
  const [{ id }, query, { claims }] = await Promise.all([params, searchParams, requireUser()]);
  const group = await getGroup(id);
  if (!group) notFound();
  const me = claims.sub;
  const isOwner = group.owner_id === me;
  const view = one(query.view) === "activity" ? "activity" : "posts";
  const nameOf = new Map(group.members.map((m) => [m.id, m.id === me ? "You" : m.name]));
  const friends = await getMyFriends();
  const friendIds = new Set(friends.map((f) => f.id));
  const memberIds = new Set(group.members.map((m) => m.id));

  const tabs = (
    <div className="segmented friends-view-toggle" role="group" aria-label="Group sections">
      {(
        [
          ["posts", "Posts", `/groups/${id}`],
          ["activity", "Reading activity", `/groups/${id}?view=activity`],
        ] as const
      ).map(([key, label, href]) => (
        <Link
          key={key}
          href={href}
          className={`seg-btn ${view === key ? "active" : ""}`}
          aria-current={view === key ? "page" : undefined}
        >
          {label}
        </Link>
      ))}
    </div>
  );

  return (
    <>
      <Link href="/groups" className="back-link">
        ← All groups
      </Link>
      <h1 className="page-title">{group.name}</h1>
      <p className="insights-sub">
        {group.members.length} {group.members.length === 1 ? "member" : "members"}, started by{" "}
        {group.owner_id === me
          ? "you"
          : (group.members.find((m) => m.id === group.owner_id)?.name ?? "a member")}
      </p>
      <GroupSettings groupId={id} name={group.name} isOwner={isOwner} viewerId={me} />

      <section className="card">
        <h2 className="section-title">Members ({group.members.length})</h2>
        <ul className="group-members">
          {group.members.map((m) => (
            <li key={m.id} className="toolbar space">
              <span className="group-member">
                <Avatar name={m.name} avatar={m.avatar} size={36} />
                <strong>{nameOf.get(m.id)}</strong>
                {m.id === group.owner_id && <span className="feed-you-tag"> Owner</span>}
              </span>
              {isOwner && m.id !== me && <RemoveMemberButton groupId={id} userId={m.id} />}
            </li>
          ))}
        </ul>
        {group.members.length >= GROUP_MEMBER_LIMIT ? (
          <LimitNote>{LIMIT_REASONS.group}</LimitNote>
        ) : (
          isOwner && (
            <AddMemberForm groupId={id} friends={friends.filter((f) => !memberIds.has(f.id))} />
          )
        )}
        <p className="tiny">
          Members see each other&apos;s reading activity here, but not each other&apos;s libraries,
          notes or reviews.
        </p>
      </section>

      {tabs}
      {view === "posts" ? (
        <Posts groupId={id} viewerId={me} isOwner={isOwner} nameOf={nameOf} />
      ) : (
        <Activity
          groupId={id}
          viewerId={me}
          members={group.members.map((m) => ({ id: m.id, display_name: m.name }))}
          canOpenIds={new Set([me, ...friendIds])}
          limit={feedLimit(one(query.limit))}
        />
      )}
    </>
  );
}

async function Posts({
  groupId,
  viewerId,
  isOwner,
  nameOf,
}: {
  groupId: string;
  viewerId: string;
  isOwner: boolean;
  nameOf: Map<string, string>;
}) {
  const [posts, localDate] = await Promise.all([getGroupPosts(groupId, 100), localDateOf()]);
  const social = await getFeedSocial(
    [],
    posts.map((p) => p.id),
  );
  return (
    <>
      <section className="card">
        <PostComposer groupId={groupId} />
      </section>
      {posts.length === 0 ? (
        <div className="card feed-empty">
          <strong>No posts yet</strong>
          <p>Start the conversation: what is everyone reading?</p>
        </div>
      ) : (
        posts.map((p) => {
          const target = { kind: "group_post", postId: p.id } as const;
          return (
            <article key={p.id} className="feed-event feed-post">
              <header className="feed-post-header">
                <div className="feed-post-byline">
                  {/* A member who left keeps their posts; they show as Former member. */}
                  <strong>{nameOf.get(p.user_id) ?? "Former member"}</strong>
                </div>
                <time dateTime={p.created_at}>{formatDate(localDate(p.created_at))}</time>
              </header>
              <p className="group-post-body">{p.body}</p>
              {(p.user_id === viewerId || isOwner) && (
                <DeletePostButton groupId={groupId} postId={p.id} />
              )}
              <FeedSocialBar
                target={target}
                social={social.get(feedTargetKey(target)) ?? EMPTY_SOCIAL}
                viewerId={viewerId}
                ownItem={p.user_id === viewerId}
              />
            </article>
          );
        })
      )}
    </>
  );
}

async function Activity({
  groupId,
  viewerId,
  members,
  canOpenIds,
  limit,
}: {
  groupId: string;
  viewerId: string;
  members: { id: string; display_name: string }[];
  /** Readers whose book pages the viewer may open (themselves and friends). */
  canOpenIds: Set<string>;
  limit: number;
}) {
  const [{ books, sessions }, today] = await Promise.all([getGroupActivity(groupId), localToday()]);
  const feed = friendActivityFeed({
    viewerId,
    acceptedFriendIds: members.map((m) => m.id),
    profiles: members,
    books,
    sessions,
    today,
    limit,
  });
  const ids = new Set(feed.events.map((e) => e.bookId).filter((b): b is string => Boolean(b)));
  const covers = new Map<string, FeedBook>(
    books
      .filter((b) => b.id && ids.has(b.id))
      .map((b) => [
        b.id!,
        {
          id: b.id!,
          title: b.title ?? "",
          author: b.author ?? null,
          cover_url: b.cover_url ?? null,
        },
      ]),
  );
  const social = await getFeedSocial([...ids]);
  if (!feed.total)
    return (
      <div className="card feed-empty">
        <strong>No reading activity yet</strong>
        <p>When members start, finish or log reading, it shows here.</p>
      </div>
    );
  return (
    <div className="friends-feed-wrap">
      <FeedEventList
        events={feed.events}
        books={covers}
        social={social}
        viewerId={viewerId}
        canOpen={(e) => Boolean(e.ownerId && canOpenIds.has(e.ownerId))}
      />
      {feed.hasMore && (
        <Link
          className="btn block feed-more"
          href={`/groups/${groupId}?view=activity&limit=${limit + FEED_PAGE}`}
          scroll={false}
        >
          Show older activity ({feed.total - feed.events.length} more)
        </Link>
      )}
      {feed.capped && <LimitNote>{LIMIT_REASONS.feed}</LimitNote>}
    </div>
  );
}
