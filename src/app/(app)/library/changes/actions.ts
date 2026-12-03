"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/utils/supabase/server";

export async function applyReviewedChanges(ids: unknown, undo = false) {
  const parsed = z.array(z.guid()).min(1).max(25).safeParse(ids);
  if (!parsed.success || typeof undo !== "boolean")
    return { error: "Choose up to 25 reviewed changes." };
  const { supabase, claims } = await requireUser();
  const outcomes = [];
  for (const id of new Set(parsed.data)) {
    const { data, error } = await supabase.rpc("apply_library_change", {
      p_item_id: id,
      p_undo: undo,
    });
    const state = error?.code === "23505" ? "conflict" : error ? "retry" : (data ?? "unavailable");
    const message =
      state === "conflict"
        ? "Library data changed after preview. Review it again before applying or undoing."
        : state === "edition-conflict"
          ? "This edition conflicts with saved pages or chapter maps."
          : state === "created-book"
            ? "Review this new book in the library before removing it."
            : state === "retry"
              ? "This item could not be saved. It can be retried."
              : null;
    if (message && state !== "created-book") {
      await supabase
        .from("library_change_items")
        .update({
          message,
          ...(!undo && (state === "conflict" || state === "edition-conflict")
            ? { state: "conflict" }
            : {}),
        })
        .eq("id", id)
        .eq("user_id", claims.sub)
        .eq("state", undo ? "applied" : "pending");
    }
    if (state === "applied" || state === "undone") {
      const { data: item } = await supabase
        .from("library_change_items")
        .select("book_id")
        .eq("id", id)
        .eq("user_id", claims.sub)
        .maybeSingle();
      if (item?.book_id) revalidatePath(`/books/${item.book_id}`);
    }
    outcomes.push({ id, state, message });
  }
  for (const path of [
    "/library",
    "/library/changes",
    "/library/shelves",
    "/insights",
    "/friends",
    "/recaps",
    "/log",
    "/shelf",
  ]) {
    revalidatePath(path);
  }
  return { outcomes };
}

export async function discardPendingBatch(batch: string) {
  if (!z.guid().safeParse(batch).success) return;
  const { supabase, claims } = await requireUser();
  const { error } = await supabase
    .from("library_change_items")
    .update({ state: "conflict", message: "Superseded by a new review." })
    .eq("batch_id", batch)
    .eq("user_id", claims.sub)
    .eq("state", "pending");
  if (error) throw new Error("Could not close the old review. Try again.");
  revalidatePath("/library/changes");
}
