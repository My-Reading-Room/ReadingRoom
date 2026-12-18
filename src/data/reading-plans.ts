import "server-only";

import type { ActivityMode, IsoDate } from "@/lib/types";
import { requireUser } from "@/utils/supabase/server";

export type ReadingPlan = {
  minutesPerDay: number;
  finishBy: IsoDate | null;
  activityMode: ActivityMode;
  saved: boolean;
};

/** The default until the reader saves their own: half an hour a day. */
export const DEFAULT_PLAN: ReadingPlan = {
  minutesPerDay: 30,
  finishBy: null,
  activityMode: "reading",
  saved: false,
};

/** The reader's plan for one of their books (owner-only by RLS). */
export async function getReadingPlan(bookId: string): Promise<ReadingPlan> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("reading_plans")
    .select("minutes_per_day,finish_by,activity_mode")
    .eq("book_id", bookId)
    .maybeSingle();
  if (error) throw new Error("Could not load this reading plan.");
  return data
    ? {
        minutesPerDay: data.minutes_per_day,
        finishBy: data.finish_by,
        activityMode: data.activity_mode as ActivityMode,
        saved: true,
      }
    : DEFAULT_PLAN;
}
