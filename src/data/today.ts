import "server-only";

import { friendActivityFeed } from "@/lib/friend-feed";
import { acceptedFriendIds, type FriendRow } from "@/lib/friendship";
import { addDays, dailyGoalForYear } from "@/lib/insights-period";
import { dailyGoalTargetAt } from "@/lib/reading-metrics";
import type { FriendUpdate } from "@/lib/today";
import { anchoredGoalHistory, profileTrackingStart } from "@/lib/tracking-start";
import type { GoalHistoryRow, GoalInput, IsoDate, ReadingSession, UserBook } from "@/lib/types";
import { requireUser } from "@/utils/supabase/server";

import { fetchAllRows } from "./fetch-all";

/**
 * The newest thing an accepted friend did (started, read or finished), for the
 * one-line update on Today. Only friends' rows are read, and only the summary
 * line leaves the server. Null when there are no friends or nothing to show;
 * a failure also returns null so Today still renders.
 */
export async function getLatestFriendUpdate(today: IsoDate): Promise<FriendUpdate | null> {
  try {
    const { supabase, claims } = await requireUser();
    const { data: relationships, error } = await supabase.rpc("my_friendships");
    if (error) return null;
    const friendIds = acceptedFriendIds(
      ((relationships ?? []) as FriendRow[]).filter((f) => f.state === "accepted"),
    );
    if (!friendIds.length) return null;

    const [profiles, books, sessions] = await Promise.all([
      supabase
        .from("profiles")
        .select("id,display_name")
        .in("id", friendIds)
        .then((r) => r.data ?? []),
      fetchAllRows<UserBook>((from, to) =>
        supabase
          .from("library_books")
          .select("*")
          .in("user_id", friendIds)
          .order("id")
          .range(from, to),
      ),
      // Recent sessions are enough to find the latest one.
      fetchAllRows<ReadingSession>((from, to) =>
        supabase
          .from("reading_sessions")
          .select("*")
          .in("user_id", friendIds)
          .gte("session_date", addDays(today, -60))
          .order("id")
          .range(from, to),
      ),
    ]);
    // The viewer's own rows are never passed in, so every event is a friend's.
    const [event] = friendActivityFeed({
      viewerId: claims.sub,
      acceptedFriendIds: friendIds,
      profiles,
      books,
      sessions,
      today,
      limit: 1,
    }).events;
    if (!event) return null;
    return {
      readerName: event.readerName,
      kind: event.kind,
      title: event.title,
      date: event.date,
      rating: event.rating ?? null,
      minutes: event.minutes,
    };
  } catch (error) {
    console.error("Friend update failed to load", error);
    return null;
  }
}

/**
 * The signed-in reader's daily minutes goal on a date, from the same dated goal
 * history Insights and Today use (30 when nothing is set).
 */
export async function getDailyTarget(date: IsoDate): Promise<number> {
  const { supabase, claims } = await requireUser();
  const [goals, history, profile] = await Promise.all([
    supabase.from("reading_goals").select("*").eq("user_id", claims.sub),
    supabase
      .from("reading_goal_history")
      .select("effective_date,target_minutes")
      .eq("user_id", claims.sub),
    supabase
      .from("profiles")
      .select("created_at,tracking_start_date,tracking_start_goal_minutes")
      .eq("id", claims.sub)
      .maybeSingle(),
  ]);
  const goalHistory = anchoredGoalHistory(
    (history.data ?? []) as GoalHistoryRow[],
    profileTrackingStart(profile.data),
    profile.data?.tracking_start_goal_minutes,
  );
  return dailyGoalTargetAt(
    goalHistory,
    date,
    dailyGoalForYear((goals.data ?? []) as GoalInput[], Number(date.slice(0, 4))),
  );
}
