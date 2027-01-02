import "server-only";

import type {
  FriendRow,
  IncomingEmailRequest,
  OpenFriendCode,
  SentEmailRequest,
} from "@/lib/friendship";
import { requireUser } from "@/utils/supabase/server";

/**
 * The signed-in reader's profile plus every relationship they are part of.
 * Names come from my_friendships(), which only returns the other person's
 * display name, so a pending requester can be recognised without access.
 * Codes and email requests come from their own functions (#7).
 */
export async function getSettingsData() {
  const { supabase, claims } = await requireUser();
  const [
    { data: profile },
    { data: relationships, error },
    { data: codes },
    { data: sent },
    { data: incoming },
    { data: ownedGroups },
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("id,display_name,avatar,tracking_start_date,tracking_start_goal_minutes")
      .eq("id", claims.sub)
      .single(),
    supabase.rpc("my_friendships"),
    supabase.rpc("my_friend_invites"),
    supabase.rpc("my_sent_friend_email_requests"),
    supabase.rpc("my_incoming_friend_email_requests"),
    // Groups you own are deleted with your account, so the delete form names them.
    supabase.from("reading_groups").select("id,name").eq("owner_id", claims.sub).order("name"),
  ]);
  return {
    me: claims.sub,
    email: typeof claims.email === "string" ? claims.email : "",
    profile: profile!,
    friendships: (relationships ?? []) as FriendRow[],
    friendshipsError: Boolean(error),
    openCodes: (codes ?? []) as OpenFriendCode[],
    sentRequests: (sent ?? []) as SentEmailRequest[],
    incomingRequests: (incoming ?? []) as IncomingEmailRequest[],
    ownedGroups: ownedGroups ?? [],
  };
}
