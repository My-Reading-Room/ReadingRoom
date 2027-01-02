"use server";

import { createClient as createStatelessClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { AVATARS, INITIALS_COLORS, initialsValue, isAvatar } from "@/lib/avatars";
import { rateLimit } from "@/utils/api/rate-limit";
import { clientToday } from "@/utils/client-date";
import { supabasePublishableKey, supabaseUrl } from "@/utils/supabase/env";
import { deleteAuthUser } from "@/utils/supabase/account-admin";
import { createClient, requireUser, requireVerifiedUser } from "@/utils/supabase/server";

export type SettingsState = { error?: string; message?: string; code?: string; deleted?: boolean };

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

// A picture on the lists, or initials in one of the colours ("" is gold).
const avatarSchema = z.enum([...AVATARS, ...INITIALS_COLORS.map(initialsValue)]);

/** Save the reader's picture, or their initials' colour. RLS limits the update to their own profile. */
export async function saveAvatar(_prev: SettingsState, formData: FormData): Promise<SettingsState> {
  const avatar = avatarSchema.safeParse(formData.get("avatar") ?? "");
  if (!avatar.success) return { error: "Choose one of the pictures." };
  const { supabase, claims } = await requireUser();
  const { error } = await supabase
    .from("profiles")
    .update({ avatar: avatar.data || null })
    .eq("id", claims.sub);
  if (error) return { error: "Could not save your picture." };
  revalidatePath("/", "layout");
  return {
    message: isAvatar(avatar.data)
      ? "Saved. Friends will see it beside your name."
      : "Saved. Friends will see your initials.",
  };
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

/** A one-use, seven-day code. Whoever uses it becomes a friend straight away (#7). */
export async function createFriendCode(): Promise<SettingsState> {
  const { supabase } = await requireVerifiedUser();
  const { data, error } = await supabase.rpc("create_friend_invite");
  if (error || !data) return { error: "Could not create a friend code. Try again later." };
  revalidatePath("/settings");
  return { message: "Friend code created. It works once, for 7 days.", code: data };
}

const rowId = z.uuid();

/** Cancel one of your open friend codes, so nobody can use it. */
export async function cancelFriendCode(id: string): Promise<SettingsState> {
  if (!rowId.safeParse(id).success) return { error: "Refresh and try again." };
  const { supabase } = await requireVerifiedUser();
  const { data, error } = await supabase.rpc("revoke_friend_invite", { p_id: id });
  if (error) return { error: "Could not cancel this code. Refresh and try again." };
  revalidatePath("/settings");
  return {
    message: data
      ? "Code cancelled. Nobody can use it now."
      : "This code was already used or expired.",
  };
}

/**
 * Use someone's code to become friends at once. Rate-limited per reader (#7);
 * codes are also 122 random bits, single-use and expire.
 */
export async function redeemFriendCode(
  _prev: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const code = String(formData.get("code") ?? "").trim();
  if (!/^[a-fA-F0-9]{32}$/.test(code)) return { error: "Enter a valid friend code." };
  const { supabase, user } = await requireVerifiedUser();
  const limited = rateLimit(`request-friend:${user.id}`, { limit: 10, windowMs: 15 * 60_000 });
  if (!limited.ok)
    return {
      error: `Too many attempts. Try again in ${Math.ceil(limited.retryAfterSeconds / 60)} minutes.`,
    };
  const { error } = await supabase.rpc("request_friendship", { p_code: code });
  // 22023: the friend limit, whose message says why. Otherwise one message for
  // every failure, so a code's state isn't revealed.
  if (error?.code === "22023") return { error: error.message };
  if (error) return { error: "That code didn't work. It may be expired, used, or unavailable." };
  revalidatePath("/", "layout");
  return { message: "You're now friends. You can see each other's reading." };
}

const emailSchema = z.email().max(254);

/**
 * Ask a friend by their exact email (#7). The reply is the same whether or not
 * the address has an account, so this can't be used to find out who signed up.
 */
export async function sendFriendEmailRequest(
  _prev: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  if (!emailSchema.safeParse(email).success) return { error: "Enter a full email address." };
  const { supabase, user } = await requireVerifiedUser();
  const limited = rateLimit(`email-friend:${user.id}`, { limit: 10, windowMs: 15 * 60_000 });
  if (!limited.ok)
    return {
      error: `Too many requests. Try again in ${Math.ceil(limited.retryAfterSeconds / 60)} minutes.`,
    };
  const { error } = await supabase.rpc("send_friend_email_request", { p_email: email });
  // 22023: your own address, or 20 requests already waiting; the message says which.
  if (error?.code === "22023") return { error: error.message };
  if (error) return { error: "Could not send the request. Try again later." };
  revalidatePath("/settings");
  return {
    message: `Request sent to ${email}. If they have an account, or make one with that address, they'll see it in Settings and can accept.`,
  };
}

/** Withdraw a request you sent by email. */
export async function cancelFriendEmailRequest(id: string): Promise<SettingsState> {
  if (!rowId.safeParse(id).success) return { error: "Refresh and try again." };
  const { supabase } = await requireVerifiedUser();
  const { error } = await supabase.rpc("cancel_friend_email_request", { p_id: id });
  if (error) return { error: "Could not cancel this request. Refresh and try again." };
  revalidatePath("/settings");
  return { message: "Request cancelled." };
}

/** Accept or decline a request someone sent to your email. */
export async function respondFriendEmailRequest(
  id: string,
  accept: boolean,
): Promise<SettingsState> {
  if (!rowId.safeParse(id).success) return { error: "Refresh and try again." };
  const { supabase } = await requireVerifiedUser();
  const { error } = await supabase.rpc("respond_friend_email_request", {
    p_id: id,
    p_accept: accept,
  });
  if (error?.code === "22023") return { error: error.message };
  if (error) return { error: "This request is no longer available. Refresh to see the latest." };
  revalidatePath("/", "layout");
  return { message: accept ? "You're now friends." : "Request declined." };
}

const FRIEND_ACTIONS = ["accept", "decline", "cancel", "unfriend", "block", "unblock"] as const;

export async function changeFriendship(otherId: string, action: string): Promise<SettingsState> {
  const other = z.guid().safeParse(otherId);
  const parsed = z.enum(FRIEND_ACTIONS).safeParse(action);
  if (!other.success || !parsed.success) return { error: "Choose a valid action." };
  const { supabase } = await requireVerifiedUser();
  const { error } = await supabase.rpc("friendship_action", {
    p_other: other.data,
    p_action: parsed.data,
  });
  // 22023: a friend limit (social_limits migration); its message says which and why.
  if (error?.code === "22023") return { error: error.message };
  if (error) return { error: "Could not update this friendship. Refresh and try again." };
  revalidatePath("/settings");
  revalidatePath("/friends", "layout");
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

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password.").max(256),
    password: z
      .string()
      .min(8, "Use at least 8 characters.")
      .max(256, "Use at most 256 characters."),
    confirmPassword: z.string().min(1, "Confirm your new password."),
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: "New passwords do not match.",
    path: ["confirmPassword"],
  })
  .refine((v) => v.password !== v.currentPassword, {
    message: "Choose a password different from your current one.",
    path: ["password"],
  });

/**
 * Check a reader's password on a throwaway client, so this device's own
 * session cookies aren't touched. Returns that client and its new session,
 * or null if the password is wrong.
 */
async function checkPassword(userId: string, email: string, password: string) {
  const checker = createStatelessClient(supabaseUrl, supabasePublishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await checker.auth.signInWithPassword({ email, password });
  if (error || data.user?.id !== userId || !data.session) return null;
  return { checker, session: data.session };
}

/**
 * Change your password from Settings (#18). Needs the current password, then
 * signs out every other device; this one stays signed in. Rate-limited so the
 * form can't be used to guess the current password.
 */
export async function changePassword(
  _prev: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const parsed = passwordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  const { supabase, user } = await requireVerifiedUser();
  const limited = rateLimit(`change-password:${user.id}`, { limit: 5, windowMs: 15 * 60_000 });
  if (!limited.ok)
    return {
      error: `Too many attempts. Try again in ${Math.ceil(limited.retryAfterSeconds / 60)} minutes.`,
    };
  if (!user.email) return { error: "This account has no email to check the password against." };
  // Its session is revoked by "others" below.
  const checked = await checkPassword(user.id, user.email, parsed.data.currentPassword);
  if (!checked) return { error: "Your current password is incorrect." };
  const { checker, session: freshSession } = checked;
  // Change it on that seconds-old session: with Supabase's "Secure password
  // change" on, only a recently signed-in session may change a password
  // without an emailed code, and this device's session may be days old.
  // current_password satisfies "require current password" if that's ever on.
  const { error } = await checker.auth.updateUser({
    password: parsed.data.password,
    current_password: parsed.data.currentPassword,
  });
  if (error) return { error: "Could not change your password. Try again." };
  // Supabase ends every other session when a password changes, this device's
  // included, so this device carries on with the fresh session (new cookies).
  const { error: adopt } = await supabase.auth.setSession({
    access_token: freshSession.access_token,
    refresh_token: freshSession.refresh_token,
  });
  if (adopt) return { message: "Password changed. Sign in again with your new password." };
  await supabase.auth.signOut({ scope: "others" });
  return { message: "Password changed. Every other device has been signed out." };
}

/**
 * Sign out of every device, this one included (#18). Revokes every refresh
 * token; other devices lose access within one access-token lifetime (up to an
 * hour), and at once for anything that checks with requireVerifiedUser().
 */
export async function signOutEverywhere(): Promise<void> {
  const { supabase } = await requireVerifiedUser();
  await supabase.auth.signOut({ scope: "global" });
}

const deleteSchema = z.object({
  password: z.string().min(1, "Enter your password.").max(256),
  understand: z.literal("on", { error: "Tick the box to confirm." }),
});

/**
 * Permanently delete your account (#16). Needs your password and a ticked
 * confirmation, is rate-limited, then deletes the account on the server with
 * the secret key; every row of yours cascades. The browser then wipes the
 * device like a logout.
 */
export async function deleteAccount(
  _prev: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const parsed = deleteSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  const { user } = await requireVerifiedUser();
  const limited = rateLimit(`delete-account:${user.id}`, { limit: 5, windowMs: 15 * 60_000 });
  if (!limited.ok)
    return {
      error: `Too many attempts. Try again in ${Math.ceil(limited.retryAfterSeconds / 60)} minutes.`,
    };
  if (!user.email) return { error: "This account has no email to check the password against." };
  const checked = await checkPassword(user.id, user.email, parsed.data.password);
  if (!checked) return { error: "That password is incorrect." };
  if (!(await deleteAuthUser(user.id)))
    return { error: "Could not delete your account. Nothing was removed; try again later." };
  // Cookies are left alone here: changing them re-renders /settings, whose
  // layout would redirect before the browser could wipe the device. The
  // browser wipes it, then calls finishAccountDeletion().
  return { deleted: true };
}

/** After deleteAccount(): clear this device's auth cookies and leave for /login. */
export async function finishAccountDeletion(): Promise<never> {
  const supabase = await createClient();
  // The account and its sessions are gone; this only removes the cookies.
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login?deleted=1");
}
