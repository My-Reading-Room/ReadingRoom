"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { rateLimit } from "@/utils/api/rate-limit";
import { clientToday } from "@/utils/client-date";
import { requireUser } from "@/utils/supabase/server";

export type SettingsState = { error?: string; message?: string; code?: string };

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export async function saveProfile(
  _prev: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const name = String(formData.get("display_name") ?? "").trim();
  if (!name || name.length > 80)
    return { error: "Please enter a display name under 80 characters." };
  const { supabase, claims } = await requireUser();
  const { error } = await supabase
    .from("profiles")
    .update({ display_name: name })
    .eq("id", claims.sub);
  if (error) return { error: "Could not save your display name." };
  revalidatePath("/", "layout");
  return { message: "Display name updated." };
}

export async function saveTrackingStart(
  _prev: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const value = String(formData.get("tracking_start_date") ?? "");
  const today = clientToday(formData.get("today"));
  const valid =
    ISO.test(value) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
  if (!valid || value > today)
    return { error: "Choose a valid tracking start date on or before today." };
  const minutes = Number(formData.get("tracking_start_goal_minutes"));
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
    return { error: "Starting daily goal must be 1–1,440 whole minutes." };
  }
  const { supabase, claims } = await requireUser();
  const { error } = await supabase
    .from("profiles")
    .update({ tracking_start_date: value, tracking_start_goal_minutes: minutes })
    .eq("id", claims.sub);
  if (error) return { error: "Could not save the tracking start date." };
  revalidatePath("/", "layout");
  return {
    message:
      "Tracking date and starting daily goal saved. Existing sessions and later goal changes remain unchanged.",
  };
}

/** A one-use, seven-day code. Redeeming it sends a request; it never grants access. */
export async function createFriendCode(): Promise<SettingsState> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("create_friend_invite");
  if (error || !data) return { error: "Could not create a friend code. Try again later." };
  return { message: "Friend code created. It works once, for 7 days.", code: data };
}

/**
 * Send a friend request with someone's code. Rate-limited per reader (#7);
 * codes are also 122 random bits, single-use and expire.
 */
export async function redeemFriendCode(
  _prev: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const code = String(formData.get("code") ?? "").trim();
  if (!/^[a-fA-F0-9]{32}$/.test(code)) return { error: "Enter a valid friend code." };
  const { supabase, claims } = await requireUser();
  const limited = rateLimit(`request-friend:${claims.sub}`, { limit: 10, windowMs: 15 * 60_000 });
  if (!limited.ok)
    return {
      error: `Too many attempts. Try again in ${Math.ceil(limited.retryAfterSeconds / 60)} minutes.`,
    };
  const { error } = await supabase.rpc("request_friendship", { p_code: code });
  // One message for every failure, so a code's state isn't revealed.
  if (error) return { error: "That code didn't work. It may be expired, used, or unavailable." };
  revalidatePath("/settings");
  return { message: "Friend request sent. You'll see each other once they accept." };
}

const FRIEND_ACTIONS = ["accept", "decline", "cancel", "unfriend", "block", "unblock"] as const;

export async function changeFriendship(otherId: string, action: string): Promise<SettingsState> {
  const other = z.guid().safeParse(otherId);
  const parsed = z.enum(FRIEND_ACTIONS).safeParse(action);
  if (!other.success || !parsed.success) return { error: "Choose a valid action." };
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("friendship_action", {
    p_other: other.data,
    p_action: parsed.data,
  });
  if (error) return { error: "Could not update this friendship. Refresh and try again." };
  revalidatePath("/settings");
  revalidatePath("/friends");
  return {
    message: {
      accept: "Request accepted. You can now see each other's profiles.",
      decline: "Request declined.",
      cancel: "Request cancelled.",
      unfriend: "Unfriended. Neither of you can see the other's profile now.",
      block: "Blocked. They can't see your profile or send you requests.",
      unblock: "Unblocked.",
    }[parsed.data],
  };
}
