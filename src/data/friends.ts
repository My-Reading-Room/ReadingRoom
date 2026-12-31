import "server-only";

import { acceptedFriendIds, type FriendRow } from "@/lib/friendship";
import type { GoalHistoryRow, GoalInput, ReadingSession, UserBook } from "@/lib/types";
import { requireUser } from "@/utils/supabase/server";

import { fetchAllRows } from "./fetch-all";

/**
 * Everything the Friends page compares, for the signed-in reader plus their
 * accepted friends (my_friendships). Pending, declined and blocked people are
 * never queried, and RLS independently returns nothing for them.
 * This stays on the server: pages render from it and send only the result.
 */
export async function getFriendsData() {
  const { supabase, me, friends, friendIds, readers } = await getReaders();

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

/** The signed-in reader and their accepted friends (my_friendships). */
async function getReaders() {
  const { supabase, claims } = await requireUser();
  const me = claims.sub;
  const { data: relationships, error } = await supabase.rpc("my_friendships");
  if (error) throw new Error("Could not load your friends.");
  const friends = ((relationships ?? []) as FriendRow[]).filter((f) => f.state === "accepted");
  const friendIds = acceptedFriendIds(friends);
  return { supabase, me, friends, friendIds, readers: [me, ...friendIds] };
}

// Only what friendActivityFeed() and the friends panel read: never notes or other private fields.
const FEED_BOOK_COLUMNS =
  "id,user_id,title,author,cover_url,status,rating,started_on,finished_on,read_history";
const FEED_SESSION_COLUMNS =
  "id,user_id,user_book_id,session_date,start_local_time,duration_minutes,activity_mode,read_number";
type FeedBookRow = Pick<
  UserBook,
  | "id"
  | "user_id"
  | "title"
  | "author"
  | "cover_url"
  | "status"
  | "rating"
  | "started_on"
  | "finished_on"
  | "read_history"
>;
type FeedSessionRow = Pick<
  ReadingSession,
  | "id"
  | "user_id"
  | "user_book_id"
  | "session_date"
  | "start_local_time"
  | "duration_minutes"
  | "activity_mode"
  | "read_number"
>;

/**
 * The Activity feed's inputs for you and your accepted friends: slim rows
 * instead of getFriendsData()'s full ones (Compare needs those). Server only.
 */
export async function getFriendsFeedData() {
  const { supabase, me, friends, friendIds, readers } = await getReaders();
  const [profiles, books, sessions] = await Promise.all([
    supabase
      .from("profiles")
      .select("id,display_name,avatar")
      .in("id", readers)
      .then((r) => r.data ?? []),
    fetchAllRows((from, to) =>
      supabase
        .from("library_books")
        .select(FEED_BOOK_COLUMNS)
        .in("user_id", readers)
        .order("id")
        .range(from, to)
        .overrideTypes<FeedBookRow[], { merge: false }>(),
    ),
    fetchAllRows((from, to) =>
      supabase
        .from("reading_sessions")
        .select(FEED_SESSION_COLUMNS)
        .in("user_id", readers)
        .order("id")
        .range(from, to)
        .overrideTypes<FeedSessionRow[], { merge: false }>(),
    ),
  ]);
  return { me, friends, friendIds, profiles, books, sessions };
}
