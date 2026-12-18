"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { clientToday } from "@/utils/client-date";
import { requireUser } from "@/utils/supabase/server";

export type PlanActionState = { error?: string; message?: string };

const planForm = z.object({
  bookId: z.guid(),
  minutes: z.coerce.number().int().min(1).max(1440),
  finishBy: z.union([z.literal(""), z.iso.date()]),
  mode: z.enum(["reading", "audiobook", "read_listen"]),
});

/** Save (or replace) the reading plan for one of your books. */
export async function savePlan(_prev: PlanActionState, form: FormData): Promise<PlanActionState> {
  const parsed = planForm.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Enter minutes per day (1–1440) and a valid date." };
  const { bookId, minutes, finishBy, mode } = parsed.data;
  if (finishBy && finishBy < clientToday(form.get("today")))
    return { error: "Choose a finish-by date from today on." };
  const { supabase, claims } = await requireUser();
  const { error } = await supabase.from("reading_plans").upsert(
    {
      book_id: bookId,
      user_id: claims.sub,
      minutes_per_day: minutes,
      finish_by: finishBy || null,
      activity_mode: mode,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "book_id" },
  );
  // RLS refuses a plan for someone else's book; that lands here too.
  if (error) return { error: "Could not save this plan." };
  revalidatePath(`/books/${bookId}`);
  return { message: "Plan saved." };
}
