import "server-only";

import type { SeasonDates, SeasonEntry } from "@/lib/season";
import { requireUser } from "@/utils/supabase/server";

export type Season = SeasonDates & { id: string };
export type SeasonPick = { month: string; title: string; author: string | null };
export type SeasonData = { players: string[]; picks: SeasonPick[]; entries: SeasonEntry[] };

/** A group's seasons, newest first (RLS: members only). */
export async function getSeasons(groupId: string): Promise<Season[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("reading_seasons")
    .select("id,start_month,months,ended_on")
    .eq("group_id", groupId)
    .order("start_month", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw new Error("Could not load the group's seasons.");
  return data;
}

/** Who is playing a season, its picks, and what its points come from. Null if you aren't in the group. */
export async function getSeasonData(seasonId: string): Promise<SeasonData | null> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("reading_season_data", { p_season: seasonId });
  if (error) throw new Error("Could not load the leaderboard.");
  return data as SeasonData | null;
}
