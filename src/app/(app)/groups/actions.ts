"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requireUser } from "@/utils/supabase/server";
import { competitionDateError } from "@/lib/competition-dates";

const idSchema = z.guid();
export async function changeCommunity(form: FormData) {
  const area = form.get("area");
  const operation = String(form.get("operation") ?? "");
  const id = idSchema.safeParse(form.get("id"));
  const group = idSchema.safeParse(form.get("group"));
  const friend = idSchema.safeParse(form.get("friend"));
  const person = idSchema.safeParse(form.get("person"));
  const fromChallenges = form.get("return_to") === "challenges";
  const destination =
    area === "group" || group.success
      ? group.success
        ? `/groups?group=${group.data}`
        : "/groups"
      : fromChallenges
        ? `/challenges${friend.success ? `?friend=${encodeURIComponent(friend.data)}` : ""}`
        : "/friends?view=compare";
  const firstDay = String(form.get("first_day") ?? "");
  const lastDay = String(form.get("last_day") ?? "");
  const hasDates = form.has("first_day") || form.has("last_day");
  if (operation === "create" && hasDates) {
    const dateError = competitionDateError(
      firstDay,
      lastDay,
      new Date().toISOString().slice(0, 10),
    );
    if (dateError)
      redirect(
        `${destination}${destination.includes("?") ? "&" : "?"}error=${encodeURIComponent(dateError)}`,
      );
  }
  const { supabase } = await requireUser();
  const args = { p_operation: operation, p_id: id.success ? id.data : undefined };
  const result =
    area === "group"
      ? await supabase.rpc("book_group_action", {
          ...args,
          p_input: {
            name: String(form.get("label") ?? "").slice(0, 100),
            description: String(form.get("description") ?? "").slice(0, 1000),
            person: person.success ? person.data : null,
          },
        })
      : await supabase.rpc("reading_competition_action", {
          ...args,
          p_input: {
            group_id: group.success ? group.data : null,
            friend_id: friend.success ? friend.data : null,
            label: String(form.get("label") ?? "").slice(0, 100),
            metric: String(form.get("metric") ?? ""),
            duration: String(form.get("duration") ?? ""),
            ...(hasDates ? { first_day: firstDay, last_day: lastDay } : {}),
          },
        });
  revalidatePath("/groups");
  revalidatePath("/friends");
  revalidatePath("/challenges");
  if (result.error) {
    const message =
      result.error.code === "23514" || result.error.code === "22P02"
        ? "Check the name or invite code and try again."
        : result.error.code === "P0001"
          ? result.error.message
          : "Could not complete the request.";
    redirect(
      `${destination}${destination.includes("?") ? "&" : "?"}error=${encodeURIComponent(message)}`,
    );
  }
  if (area === "group") {
    if (operation === "leave" || operation === "delete") redirect("/groups");
    if (result.data) redirect(`/groups?group=${result.data}`);
  }
  redirect(destination);
}
