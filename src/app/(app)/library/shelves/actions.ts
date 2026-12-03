"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/utils/supabase/server";

export async function editPersonalShelf(
  _state: { error?: string; message?: string },
  form: FormData,
): Promise<{ error?: string; message?: string }> {
  const parsed = z
    .object({
      id: z.guid(),
      name: z.string().trim().min(1).max(120),
      sort_order: z.coerce.number().int().min(0).max(99999),
      hidden: z.boolean(),
    })
    .safeParse({
      id: form.get("id"),
      name: form.get("name"),
      sort_order: form.get("sort_order"),
      hidden: form.get("hidden") === "on",
    });
  if (!parsed.success) return { error: "Enter a valid shelf name and display order." };
  const { supabase, claims } = await requireUser();
  const { id, ...fields } = parsed.data;
  const { data, error } = await supabase
    .from("personal_shelves")
    .update(fields)
    .eq("id", id)
    .eq("user_id", claims.sub)
    .select("id")
    .maybeSingle();
  if (error || !data) return { error: "Could not update this personal shelf." };
  revalidatePath("/library/shelves");
  return { message: "Shelf saved." };
}
