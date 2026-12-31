import "server-only";

import { acceptedFriendIds, type FriendRow } from "@/lib/friendship";
import { replayCircle, type ReplayCircle } from "@/lib/replay-circle";
import type { GoalHistoryRow, GoalInput, IsoDate, ReadingSession, UserBook } from "@/lib/types";
import { requireUser } from "@/utils/supabase/server";

import { fetchAllRows } from "./fetch-all";

/**
 * Everything the Friends page compares, for the signed-in reader plus their
 * accepted friends (my_friendships). Pending, declined and blocked people are
 * never queried, and RLS independently returns nothing for them.
 * This stays on the server: pages render from it and send only the result.
 */
export async function getFriendsData() {
  const { supabase, claims } = await requireUser();
  const me = claims.sub;
  const { data: relationships, error } = await supabase.rpc("my_friendships");
  if (error) throw new Error("Could not load your friends.");
  const friends = ((relationships ?? []) as FriendRow[]).filter((f) => f.state === "accepted");
  const friendIds = acceptedFriendIds(friends);
  const readers = [me, ...friendIds];

  const [profiles, books, sessions, goals, goalHistory] = await Promise.all([
    supabase
      .from("profiles")
      .select("id,display_name,avatar,created_at,tracking_start_date,tracking_start_goal_minutes")
      .in("id", readers)
      .then((r) => r.data ?? []),
    fetchAllRows<UserBook>((from, to) =>
      supabase.from("library_books").select("*").in("user_id", readers).order("id").range(from, to),
    ),
    fetchAllRows<ReadingSession>((from, to) =>
      supabase
        .from("reading_sessions")
        .select("*")
        .in("user_id", readers)
        .order("id")
        .range(from, to),
    ),
    supabase
      .from("reading_goals")
      .select("*")
      .in("user_id", readers)
      .then((r) => (r.data ?? []) as GoalInput[]),
    supabase
      .from("reading_goal_history")
      .select("user_id,effective_date,target_minutes")
      .in("user_id", readers)
      .then((r) => (r.data ?? []) as GoalHistoryRow[]),
  ]);
  return { me, friends, friendIds, profiles, books, sessions, goals, goalHistory };
}

/**
 * The friend cards of the signed-in reader's annual Replay. Friends' rows stay
 * on the server; only the finished lines are returned. Null without friends to
 * show, or on a failure, so the rest of the Replay still opens.
 */
export async function getReplayCircle(year: number, today: IsoDate): Promise<ReplayCircle | null> {
  try {
    const { me, friends, profiles, books, sessions } = await getFriendsData();
    if (!friends.length) return null;
    return replayCircle({
      me,
      friends: friends.map((f) => ({ id: f.other_id, name: f.display_name || "Reader" })),
      profiles,
      books,
      sessions,
      year,
      today,
    });
  } catch (error) {
    console.error("Friend cards failed to load", error);
    return null;
  }
}
