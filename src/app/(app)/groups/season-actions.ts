"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { addMonths, monthOf, SEASON_LENGTHS } from "@/lib/season";
import { localToday } from "@/utils/local-today";
import { requireUser } from "@/utils/supabase/server";

import type { GroupActionState } from "./actions";

// The database functions check who may do what; 22023/42501 errors carry their own wording.
const OWN_MESSAGE = new Set(["22023", "42501"]);
const failed = (error: { code?: string; message: string }, fallback: string) => ({
  error: OWN_MESSAGE.has(error.code ?? "") ? error.message : fallback,
});

const startSchema = z.object({
  groupId: z.guid(),
  when: z.enum(["this", "next"]),
  months: z.coerce.number().refine((n) => (SEASON_LENGTHS as readonly number[]).includes(n)),
});

/** Start a season in a group you own, from the 1st of this month or next. */
export async function startSeason(
  _prev: GroupActionState,
  form: FormData,
): Promise<GroupActionState> {
  const parsed = startSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Choose when it starts and how long it lasts." };
  const { groupId, when, months } = parsed.data;
  const month = monthOf(await localToday());
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("start_reading_season", {
    p_group: groupId,
    p_start: when === "this" ? month : addMonths(month, 1),
    p_months: months,
  });
  if (error) return failed(error, "Could not start the season.");
  revalidatePath(`/groups/${groupId}`);
  return { message: "Season started. You're playing; the others can join now." };
}

/** Join or leave a season yourself. */
export async function setPlaying(
  groupId: string,
  seasonId: string,
  playing: boolean,
): Promise<GroupActionState> {
  if (!z.guid().safeParse(groupId).success || !z.guid().safeParse(seasonId).success)
    return { error: "Unknown season." };
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("set_season_player", {
    p_season: seasonId,
    p_playing: playing,
  });
  if (error) return failed(error, "Could not save that.");
  revalidatePath(`/groups/${groupId}`);
  return { message: playing ? "You're playing." : "You've left the season." };
}

/** End a season in a group you own; today is the last day that counts. */
export async function endSeason(groupId: string, seasonId: string): Promise<GroupActionState> {
  if (!z.guid().safeParse(groupId).success || !z.guid().safeParse(seasonId).success)
    return { error: "Unknown season." };
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("end_reading_season", {
    p_season: seasonId,
    p_today: await localToday(),
  });
  if (error) return failed(error, "Could not end the season.");
  revalidatePath(`/groups/${groupId}`);
  return { message: "Season ended." };
}

const pickSchema = z.object({
  groupId: z.guid(),
  seasonId: z.guid(),
  month: z.iso.date(),
  book: z.guid(),
});

/** Choose a month's group pick from your own library. */
export async function choosePick(
  _prev: GroupActionState,
  form: FormData,
): Promise<GroupActionState> {
  const parsed = pickSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Choose a month and a book." };
  const { groupId, seasonId, month, book } = parsed.data;
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("set_season_pick", {
    p_season: seasonId,
    p_month: month,
    p_book: book,
  });
  if (error) return failed(error, "Could not save the pick.");
  revalidatePath(`/groups/${groupId}`);
  return { message: "Group pick saved." };
}
