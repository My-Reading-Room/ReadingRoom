"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { SHELF_DECOR, SHELF_DISPLAY_MODES, SHELF_FINISHES } from "@/lib/shelf";
import { requireUser } from "@/utils/supabase/server";
import { revalidateShelf } from "@/utils/revalidate-shelf";

export type ShelfResult = { error?: string; message?: string };

const prefsSchema = z.object({
  finish: z.enum(SHELF_FINISHES),
  display_mode: z.enum(SHELF_DISPLAY_MODES),
  decor: z.enum(SHELF_DECOR),
});

/** Save the shelf style (Settings › Your shelf); refreshes the shelf on every page. */
export async function saveShelfPrefs(prefs: unknown): Promise<ShelfResult> {
  const parsed = prefsSchema.safeParse(prefs);
  if (!parsed.success) return { error: "Choose a valid bookshelf style." };
  const { supabase, claims } = await requireUser();
  const { error } = await supabase
    .from("shelf_settings")
    .upsert(
      { user_id: claims.sub, ...parsed.data, updated_at: new Date().toISOString() },
      { onConflict: "user_id" },
    );
  if (error) return { error: "Could not save the bookshelf style." };
  revalidatePath("/books");
  revalidateShelf();
  return { message: "Bookshelf style saved." };
}
