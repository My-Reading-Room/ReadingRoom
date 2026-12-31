import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";

import { Avatar } from "@/components/Avatar";
import { getInsightsData } from "@/data/insights";
import { getShelfData } from "@/data/shelf";
import { replayYears } from "@/lib/reading-replay";
import { localToday } from "@/utils/local-today";
import { requireUser } from "@/utils/supabase/server";

import { InsightsView } from "../../insights/InsightsView";
import { LibraryView } from "../../library/LibraryView";
import { ReplayView } from "../../insights/replay/ReplayView";

export const metadata: Metadata = { title: "A friend's room" };

const TABS = [
  ["insights", "Insights"],
  ["replay", "Replay"],
  ["books", "Books"],
] as const;
/**
 * An accepted friend's room, read-only: Insights, Replay and their Books (the
 * old Library and Bookshelf tabs, merged). Anyone else (pending, declined,
 * blocked, or no relationship) gets the same 404 as a room that doesn't exist.
 */
export default async function FriendProfilePage({
  params,
  searchParams,
}: PageProps<"/friends/[id]">) {
  const parsed = z.guid().safeParse((await params).id);
  if (!parsed.success) notFound();
  const ownerId = parsed.data;
  const { supabase, claims } = await requireUser();
  if (ownerId === claims.sub) redirect("/insights");

  const [{ data: friends }, { data: profile }] = await Promise.all([
    supabase.rpc("are_friends", { p_other: ownerId }),
    supabase.from("profiles").select("display_name,avatar").eq("id", ownerId).maybeSingle(),
  ]);
  if (!friends || !profile) notFound();
  const name = profile.display_name || "Reader";
  const today = await localToday();

  const { tab: requested, year: requestedYear } = await searchParams;
  // The same Replay years as on /insights/replay.
  const years = replayYears(today);
  const replayOpen = years.length > 0;
  const replayYear = years.includes(Number(requestedYear)) ? Number(requestedYear) : years[0];
  // Old ?tab=library and ?tab=shelf links open the merged Books tab.
  const tab =
    requested === "library" || requested === "shelf"
      ? "books"
      : (TABS.find(([id]) => id === requested && (replayOpen || id !== "replay"))?.[0] ??
        "insights");
  const nav = (
    <header className="insights-head friend-room-head">
      <div className="friend-room-title">
        <Avatar name={name} avatar={profile.avatar} size={64} />
        <div>
          <h1 className="page-title">{name}&apos;s room</h1>
          <p className="insights-sub">You can look around, but only {name} can change things.</p>
        </div>
      </div>
      <div className="friend-room-links">
        <Link className="btn-link" href={`/friends/compare?friend=${ownerId}`}>
          Compare with {name}
        </Link>
        <Link className="btn-link" href="/friends/challenges">
          Start a challenge
        </Link>
      </div>
      <nav className="insights-nav" aria-label={`${name}'s room`}>
        {TABS.filter(([id]) => replayOpen || id !== "replay").map(([id, label]) => (
          <Link
            key={id}
            href={`/friends/${ownerId}?tab=${id}`}
            aria-current={tab === id ? "page" : undefined}
          >
            {label}
          </Link>
        ))}
      </nav>
    </header>
  );

  if (tab === "books") {
    const { books } = await getShelfData(ownerId);
    return (
      <>
        {nav}
        <LibraryView books={books} />
      </>
    );
  }
  const data = await getInsightsData(ownerId);
  return (
    <>
      {nav}
      {tab === "replay" ? (
        <ReplayView
          key={replayYear}
          data={data}
          today={today}
          year={replayYear}
          years={years}
          yearHref={`/friends/${ownerId}?tab=replay&year=`}
          readerName={name}
        />
      ) : (
        <InsightsView data={data} today={today} section="friend" />
      )}
    </>
  );
}
