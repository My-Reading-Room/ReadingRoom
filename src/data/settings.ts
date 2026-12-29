import "server-only";

import type { FriendRow } from "@/lib/friendship";
import { requireUser } from "@/utils/supabase/server";

/**
 * The signed-in reader's profile plus every relationship they are part of.
 * Names come from my_friendships(), which only returns the other person's
 * display name, so a pending requester can be recognised without access.
 */
export async function getSettingsData() {
  const { supabase, claims } = await requireUser();
  const [{ data: profile }, { data: relationships, error }] = await Promise.all([
    supabase
      .from("profiles")
      .select("id,display_name,avatar,tracking_start_date,tracking_start_goal_minutes")
      .eq("id", claims.sub)
      .single(),
    supabase.rpc("my_friendships"),
  ]);
  return {
    me: claims.sub,
    email: typeof claims.email === "string" ? claims.email : "",
    profile: profile!,
    friendships: (relationships ?? []) as FriendRow[],
    friendshipsError: Boolean(error),
  };
}
