import "server-only";

import type { GoalHistoryRow, GoalInput, ReadingSession, UserBook } from "@/lib/types";
import { requireUser } from "@/utils/supabase/server";

import { fetchAllRows } from "./fetch-all";
import type { FriendRow } from "./settings";

/** Only accepted friendships can contribute books, sessions and goals.
 * Direct PostgREST reads are independently restricted by database RLS.
 */
export async function getFriendsData(year: number) {
  const { supabase, claims } = await requireUser();
  const me = claims.sub;
  const { data: all, error } = await supabase.rpc("my_friendships");
  if (error) throw new Error("Could not verify your friendships. Make sure the Batch 07 migration is applied.");
  const friends = ((all ?? []) as FriendRow[]).filter((f) => f.state === "accepted");
  const friendIds = friends.map((f) => f.other_id);
  const readers = [me, ...friendIds];
  const [profiles, books, sessions, goals, goalHistory, summaries] = await Promise.all([
    supabase
      .from("profiles")
      .select("id,display_name,created_at,tracking_start_date,tracking_start_goal_minutes")
      .in("id", readers)
      .then((r) => r.data ?? []),
    fetchAllRows<UserBook>((from, to) =>
      supabase.from("user_books").select("*").in("user_id", readers).order("id").range(from, to),
    ),
    fetchAllRows<ReadingSession>((from, to) =>
      supabase.from("reading_sessions").select("*").in("user_id", readers).order("id").range(from, to),
    ),
    supabase.from("reading_goals").select("*").in("user_id", readers)
      .then((r) => (r.data ?? []) as GoalInput[]),
    supabase.from("reading_goal_history").select("user_id,effective_date,target_minutes")
      .in("user_id", readers).then((r) => (r.data ?? []) as GoalHistoryRow[]),
    supabase.rpc("get_viewable_profile_summaries", { p_year: year }).then((r) => r.data ?? []),
  ]);
  return { me, friendIds, friends, profiles, books, sessions, goals, goalHistory, summaries };
}
