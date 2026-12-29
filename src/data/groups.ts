import "server-only";

import { z } from "zod";

import type { FriendRow } from "@/lib/friendship";
import type { BookInput, SessionInput } from "@/lib/types";
import { requireUser } from "@/utils/supabase/server";

export type GroupSummary = { id: string; name: string; owner_id: string; member_count: number };
export type GroupMember = {
  id: string;
  name: string;
  avatar: string | null;
  added_at: string;
};
export type GroupDetails = { id: string; name: string; owner_id: string; members: GroupMember[] };
export type GroupPost = { id: string; user_id: string; body: string; created_at: string };

/** Groups you're in, by name. */
export async function getMyGroups(): Promise<GroupSummary[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("my_reading_groups");
  if (error) throw new Error("Could not load your groups.");
  return (data ?? []) as GroupSummary[];
}

/** A group and its members, or null if you aren't in it (or it doesn't exist). */
export async function getGroup(groupId: string): Promise<GroupDetails | null> {
  if (!z.guid().safeParse(groupId).success) return null;
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("reading_group_details", { p_group: groupId });
  if (error) throw new Error("Could not load this group.");
  return (data as GroupDetails | null) ?? null;
}

/** The group's newest posts (RLS: members only). */
export async function getGroupPosts(groupId: string, limit: number): Promise<GroupPost[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("reading_group_posts")
    .select("id,user_id,body,created_at")
    .eq("group_id", groupId)
    .order("created_at", { ascending: false })
    .order("id")
    .limit(limit);
  if (error) throw new Error("Could not load the group's posts.");
  return data;
}

/** Members' started/finished books and sessions, only the fields the feed shows. */
export async function getGroupActivity(
  groupId: string,
): Promise<{ books: BookInput[]; sessions: SessionInput[] }> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("reading_group_activity", { p_group: groupId });
  if (error) throw new Error("Could not load the group's activity.");
  const activity = (data ?? {}) as { books?: BookInput[]; sessions?: SessionInput[] };
  return { books: activity.books ?? [], sessions: activity.sessions ?? [] };
}

/** Your accepted friends (id and name): who an owner may add. */
export async function getMyFriends(): Promise<{ id: string; name: string }[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("my_friendships");
  if (error) throw new Error("Could not load your friends.");
  return ((data ?? []) as FriendRow[])
    .filter((f) => f.state === "accepted")
    .map((f) => ({ id: f.other_id, name: f.display_name || "Reader" }));
}
