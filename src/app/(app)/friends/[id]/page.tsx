import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";

import { getInsightsData } from "@/data/insights";
import { getShelfData } from "@/data/shelf";
import { localToday } from "@/utils/local-today";
import { requireUser } from "@/utils/supabase/server";

import { InsightsView } from "../../insights/InsightsView";
import { LibraryView } from "../../library/LibraryView";
import { ReplayView } from "../../recaps/ReplayView";
import { ShelfView } from "../../shelf/ShelfView";

export const metadata: Metadata = { title: "Friend profile" };

const TABS = [
  ["insights", "Insights"],
  ["replay", "Replay"],
  ["library", "Library"],
  ["shelf", "Bookshelf"],
] as const;
/**
 * An accepted friend's profile, read-only: Insights, Replay, Library and
 * Bookshelf without editing. Anyone else (pending, declined, blocked, or no
 * relationship) gets the same 404 as a profile that doesn't exist.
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
    supabase.from("profiles").select("display_name").eq("id", ownerId).maybeSingle(),
  ]);
  if (!friends || !profile) notFound();
  const name = profile.display_name || "Reader";
  const today = await localToday();

  const requested = (await searchParams).tab;
  const tab = TABS.find(([id]) => id === requested)?.[0] ?? "insights";
  const nav = (
    <>
      <div className="eyebrow">Friend · read-only</div>
      <nav className="segmented book-tabs" aria-label={`${name}'s profile`}>
        {TABS.map(([id, label]) => (
          <Link
            key={id}
            href={`/friends/${ownerId}?tab=${id}`}
            className={`seg-btn ${tab === id ? "active" : ""}`}
            aria-current={tab === id ? "page" : undefined}
          >
            {label}
          </Link>
        ))}
      </nav>
    </>
  );

  if (tab === "library" || tab === "shelf") {
    const { books, prefs } = await getShelfData(ownerId);
    return (
      <>
        {nav}
        <h1 className="heading">
          {name}&apos;s {tab === "shelf" ? "bookshelf" : "library"}
        </h1>
        {tab === "shelf" ? (
          <ShelfView books={books} prefs={prefs} editable={false} />
        ) : (
          <LibraryView books={books} />
        )}
      </>
    );
  }
  const data = await getInsightsData(ownerId);
  return (
    <>
      {nav}
      {tab === "replay" ? (
        <ReplayView data={data} today={today} readerName={name} />
      ) : (
        <>
          <h1 className="heading">{name}&apos;s Reading Insights</h1>
          <InsightsView data={data} today={today} section="friend" />
        </>
      )}
    </>
  );
}
