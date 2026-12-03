"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/utils/supabase/server";

const identifier = z.guid();
const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;

export async function groupHubAction(form: FormData) {
  const group = identifier.safeParse(form.get("group"));
  const month = String(form.get("month") || "").slice(0, 7);
  const destination = group.success
    ? `/groups?group=${encodeURIComponent(group.data)}${monthPattern.test(month) ? `&month=${month}` : ""}`
    : "/groups";
  const errorPath = (message: string) => `${destination}&error=${encodeURIComponent(message)}`.replace("/groups&", "/groups?");
  if (!group.success) redirect("/groups?error=Invalid+group");
  const operation = String(form.get("operation") || "");
  const supported = ["post", "reply", "react", "delete_post", "delete_reply", "nominate", "vote", "unvote", "select"];
  if (!supported.includes(operation)) redirect(errorPath("Unsupported group action."));
  const post = identifier.safeParse(form.get("post_id"));
  const reply = identifier.safeParse(form.get("reply_id"));
  const nomination = identifier.safeParse(form.get("nomination_id"));
  if (["reply", "react", "delete_post", "delete_reply"].includes(operation) && !post.success)
    redirect(errorPath("Choose a discussion."));
  if (operation === "delete_reply" && !reply.success) redirect(errorPath("Choose a reply."));
  if (["vote", "select"].includes(operation) && !nomination.success)
    redirect(errorPath("Choose a nominated book."));
  if (["nominate", "vote", "unvote", "select"].includes(operation) && !monthPattern.test(month))
    redirect(errorPath("Choose a valid month."));
  const input = {
    title: String(form.get("title") ?? "").slice(0, 300),
    author: String(form.get("author") ?? "").slice(0, 200),
    body: String(form.get("body") ?? "").slice(0, 5000),
    category: String(form.get("category") ?? "general").slice(0, 30),
    spoiler: form.has("spoiler"),
    month,
    post_id: post.success ? post.data : null,
    reply_id: reply.success ? reply.data : null,
    nomination_id: nomination.success ? nomination.data : null,
    emoji: String(form.get("emoji") ?? "").slice(0, 16),
  };
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("book_group_hub_action", {
    p_group: group.data,
    p_action: operation,
    p_input: input,
  });
  if (error) redirect(errorPath(error.code === "P0001" ? error.message : "Could not save the group action."));
  revalidatePath("/groups");
  redirect(destination + (["post", "reply", "react", "delete_post", "delete_reply"].includes(operation) ? "#group-discussions" : "#group-club"));
}

export async function challengeConversationAction(form: FormData) {
  const id = identifier.safeParse(form.get("event"));
  if (!id.success) redirect("/groups?error=Invalid+challenge");
  const group = identifier.safeParse(form.get("group"));
  const destination = `/challenges/${id.data}${group.success ? `?group=${group.data}` : ""}`;
  const append = (value: string) => `${destination}${group.success ? "&" : "?"}${value}`;
  const operation = String(form.get("operation") || "");
  const body = String(form.get("body") ?? "").slice(0, 500);
  if (!["comment", "cheer"].includes(operation) || !body.trim())
    redirect(append("error=Write+a+message+first"));
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("competition_conversation_action", {
    p_event: id.data,
    p_action: operation,
    p_body: body,
  });
  if (error) redirect(append(`error=${encodeURIComponent(error.code === "P0001" ? error.message : "Could not send message.")}`));
  revalidatePath(destination);
  redirect(destination + "#match-conversation");
}
