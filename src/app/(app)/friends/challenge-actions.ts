"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { parseChallenge } from "@/lib/challenges";
import { localToday } from "@/utils/local-today";
import { requireUser } from "@/utils/supabase/server";

export type ChallengeActionState = { error?: string; message?: string };

// create_reading_challenge checks friendship, ownership of the book and the
// limits; 22023/42501 errors carry its own wording.
const OWN_MESSAGE = new Set(["22023", "42501"]);

/** Challenge a friend. It starts straight away. */
export async function createChallenge(
  _prev: ChallengeActionState,
  form: FormData,
): Promise<ChallengeActionState> {
  const today = await localToday();
  const parsed = parseChallenge(
    {
      opponent: form.get("opponent"),
      kind: form.get("kind"),
      year: form.get("year"),
      target: form.get("target"),
      book: form.get("book"),
    },
    Number(today.slice(0, 4)),
  );
  if ("error" in parsed) return { error: parsed.error };
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("create_reading_challenge", {
    p_opponent: parsed.opponent,
    p_kind: parsed.kind,
    // The unused fields for the other kind go as null.
    p_year: (parsed.kind === "books_per_year" ? parsed.year : null) as number,
    p_target: (parsed.kind === "books_per_year" ? parsed.target : null) as number,
    p_book: (parsed.kind === "same_book" ? parsed.book : null) as string,
    p_start_date: today,
  });
  if (error && OWN_MESSAGE.has(error.code)) return { error: error.message };
  if (error) return { error: "Could not start the challenge." };
  revalidatePath("/friends", "layout");
  return { message: "Challenge started." };
}

/** End a challenge you're in, for both of you. */
export async function endChallenge(id: string): Promise<ChallengeActionState> {
  if (!z.guid().safeParse(id).success) return { error: "Unknown challenge." };
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("end_reading_challenge", { p_id: id });
  if (error || !data) return { error: "Could not end that challenge." };
  revalidatePath("/friends", "layout");
  return { message: "Challenge ended." };
}
