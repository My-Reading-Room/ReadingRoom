"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { parseGroupName, parseGroupPost } from "@/lib/groups";
import { requireUser } from "@/utils/supabase/server";

export type GroupActionState = { error?: string; message?: string };

// RLS decides who may do what (owners manage, members post); these actions
// validate input and turn refusals into messages. 22023 errors carry our own
// wording (the 25-group and 50-member limits).
const LIMIT = "22023";

function refresh(groupId?: string) {
  revalidatePath("/groups");
  if (groupId) revalidatePath(`/groups/${groupId}`);
}

export async function createGroup(
  _prev: GroupActionState,
  form: FormData,
): Promise<GroupActionState> {
  const parsed = parseGroupName(form.get("name"));
  if ("error" in parsed) return { error: parsed.error };
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("create_reading_group", { p_name: parsed.name });
  if (error?.code === LIMIT) return { error: error.message };
  if (error || !data) return { error: "Could not create the group." };
  refresh();
  redirect(`/groups/${data}`);
}

export async function renameGroup(
  _prev: GroupActionState,
  form: FormData,
): Promise<GroupActionState> {
  const groupId = z.guid().safeParse(form.get("groupId"));
  if (!groupId.success) return { error: "Unknown group." };
  const parsed = parseGroupName(form.get("name"));
  if ("error" in parsed) return { error: parsed.error };
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("reading_groups")
    .update({ name: parsed.name })
    .eq("id", groupId.data)
    .select("id");
  if (error || !data?.length) return { error: "Only the group's owner can rename it." };
  refresh(groupId.data);
  return { message: "Group renamed." };
}

/** Delete a group you own, with its posts. */
export async function deleteGroup(groupId: string): Promise<GroupActionState> {
  if (!z.guid().safeParse(groupId).success) return { error: "Unknown group." };
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("reading_groups")
    .delete()
    .eq("id", groupId)
    .select("id");
  if (error || !data?.length) return { error: "Only the group's owner can delete it." };
  refresh();
  redirect("/groups");
}

/** Add one of your friends to a group you own. */
export async function addMember(
  _prev: GroupActionState,
  form: FormData,
): Promise<GroupActionState> {
  const groupId = z.guid().safeParse(form.get("groupId"));
  const userId = z.guid().safeParse(form.get("userId"));
  if (!groupId.success) return { error: "Unknown group." };
  if (!userId.success) return { error: "Choose a friend to add." };
  const { supabase } = await requireUser();
  const { error } = await supabase
    .from("reading_group_members")
    .insert({ group_id: groupId.data, user_id: userId.data });
  if (error?.code === "23505") return { error: "They're already in this group." };
  if (error?.code === LIMIT) return { error: error.message };
  if (error) return { error: "Only the owner can add people, and only their friends." };
  refresh(groupId.data);
  return { message: "Added to the group." };
}

/** Remove someone from a group you own, or leave a group (yourself). */
export async function removeMember(groupId: string, userId: string): Promise<GroupActionState> {
  if (!z.guid().safeParse(groupId).success || !z.guid().safeParse(userId).success)
    return { error: "Unknown member." };
  const { supabase, claims } = await requireUser();
  const { data, error } = await supabase
    .from("reading_group_members")
    .delete()
    .eq("group_id", groupId)
    .eq("user_id", userId)
    .select("user_id");
  if (error || !data?.length)
    return {
      error:
        userId === claims.sub
          ? "The owner can't leave; delete the group instead."
          : "Only the group's owner can remove people.",
    };
  refresh(groupId);
  if (userId === claims.sub) redirect("/groups");
  return { message: "Removed from the group." };
}

export async function addPost(_prev: GroupActionState, form: FormData): Promise<GroupActionState> {
  const groupId = z.guid().safeParse(form.get("groupId"));
  if (!groupId.success) return { error: "Unknown group." };
  const parsed = parseGroupPost(form.get("body"));
  if ("error" in parsed) return { error: parsed.error };
  const { supabase } = await requireUser();
  const { error } = await supabase
    .from("reading_group_posts")
    .insert({ group_id: groupId.data, body: parsed.body });
  if (error) return { error: "Could not post. Are you still in this group?" };
  refresh(groupId.data);
  return { message: "Posted." };
}

/** Delete your post, or any post in a group you own. */
export async function deletePost(groupId: string, postId: string): Promise<GroupActionState> {
  if (!z.guid().safeParse(groupId).success || !z.guid().safeParse(postId).success)
    return { error: "Unknown post." };
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("reading_group_posts")
    .delete()
    .eq("id", postId)
    .select("id");
  if (error || !data?.length) return { error: "Could not delete that post." };
  refresh(groupId);
  return { message: "Post deleted." };
}
