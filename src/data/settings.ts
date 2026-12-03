import "server-only";

import { requireUser } from "@/utils/supabase/server";

export type FriendRow = {
  other_id: string;
  display_name: string;
  state: "pending" | "accepted" | "declined" | "blocked";
  requested_by: string;
  blocked_by: string | null;
  created_at: string;
};

/** Friendship names are supplied by a signed-in-only participant-scoped RPC.
 * Pending/blocked people cannot query each other's profile rows directly.
 */
export async function getSettingsData() {
  const { supabase, claims } = await requireUser();
  const [{ data: profile }, { data: relationships, error }] = await Promise.all([
    supabase
      .from("profiles")
      .select("id,display_name,tracking_start_date,tracking_start_goal_minutes")
      .eq("id", claims.sub)
      .single(),
    supabase.rpc("my_friendships"),
  ]);
  return {
    me: claims.sub,
    email: typeof claims.email === "string" ? claims.email : "",
    profile: profile!,
    friendships: (relationships ?? []) as FriendRow[],
    friendshipError: Boolean(error),
  };
}
