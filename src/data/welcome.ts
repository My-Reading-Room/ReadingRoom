import "server-only";

import { acceptedFriendIds, type FriendRow } from "@/lib/friendship";
import { dailyGoalTargetAt } from "@/lib/reading-metrics";
import type { GoalHistoryRow } from "@/lib/types";
import { localToday } from "@/utils/local-today";
import { requireUser } from "@/utils/supabase/server";

export type WelcomeData = {
  name: string;
  year: number;
  /** This year's books target, or the suggested default if none is saved. */
  booksTarget: number;
  dailyMinutes: number;
  goalsSet: boolean;
  bookCount: number;
  sessionCount: number;
  friendCount: number;
};

/**
 * What the getting-started checklist needs. Every tick comes from the
 * reader's real data (books, sessions, goals, friends), so nothing about
 * onboarding progress is stored.
 */
export async function getWelcomeData(): Promise<WelcomeData> {
  const { supabase, claims } = await requireUser();
  const me = claims.sub;
  const today = await localToday();
  const year = Number(today.slice(0, 4));
  const [profile, goal, history, books, sessions, friendships] = await Promise.all([
    supabase.from("profiles").select("display_name").eq("id", me).maybeSingle(),
    supabase
      .from("reading_goals")
      .select("books_target,daily_minutes_target")
      .eq("user_id", me)
      .eq("year", year)
      .maybeSingle(),
    supabase
      .from("reading_goal_history")
      .select("effective_date,target_minutes")
      .eq("user_id", me)
      .lte("effective_date", today),
    supabase.from("user_books").select("id", { count: "exact", head: true }).eq("user_id", me),
    supabase
      .from("reading_sessions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", me),
    supabase.rpc("my_friendships"),
  ]);
  if (profile.error || goal.error || history.error || books.error || sessions.error)
    throw new Error("Could not load your getting-started checklist.");
  const historyRows = (history.data ?? []) as GoalHistoryRow[];
  return {
    name: profile.data?.display_name || "Reader",
    year,
    booksTarget: goal.data?.books_target ?? 12,
    dailyMinutes: dailyGoalTargetAt(historyRows, today, goal.data?.daily_minutes_target ?? 30),
    goalsSet: Boolean(goal.data) || historyRows.length > 0,
    bookCount: books.count ?? 0,
    sessionCount: sessions.count ?? 0,
    friendCount: acceptedFriendIds((friendships.data ?? []) as FriendRow[]).length,
  };
}

/** Whether the reader has no books yet (home sends them to the welcome page). */
export async function hasNoBooks(): Promise<boolean> {
  const { supabase, claims } = await requireUser();
  const { count, error } = await supabase
    .from("user_books")
    .select("id", { count: "exact", head: true })
    .eq("user_id", claims.sub);
  return !error && (count ?? 0) === 0;
}
