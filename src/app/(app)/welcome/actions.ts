"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/utils/supabase/server";
import { localToday } from "@/utils/local-today";

const KIND = "plan";
const KEY = "welcome-v1";
type Progress = { version: 1; step: number; done: boolean; skipped: boolean };
const defaults: Progress = { version: 1, step: 1, done: false, skipped: false };

export async function loadWelcome() {
  const { supabase, claims } = await requireUser();
  const today = await localToday();
  const year = Number(today.slice(0, 4));
  const [{ data: row }, { data: profile }, { data: goal }] = await Promise.all([
    supabase.from("reader_tool_entries").select("payload")
      .eq("user_id", claims.sub).eq("kind", KIND).eq("entry_key", KEY).maybeSingle(),
    supabase.from("profiles")
      .select("tracking_start_date,tracking_start_goal_minutes")
      .eq("id", claims.sub).maybeSingle(),
    supabase.from("reading_goals").select("books_target,daily_minutes_target")
      .eq("user_id", claims.sub).eq("year", year).maybeSingle(),
  ]);
  const value = row?.payload;
  const payload = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const step = Number(payload.step);
  return {
    progress: {
      ...defaults,
      step: Number.isInteger(step) && step >= 1 && step <= 4 ? step : 1,
      done: payload.done === true,
      skipped: payload.skipped === true,
    },
    year,
    today,
    start: profile?.tracking_start_date ?? "",
    minutes: profile?.tracking_start_goal_minutes ?? goal?.daily_minutes_target ?? 30,
    books: goal?.books_target ?? 12,
  };
}

async function storeProgress(progress: Progress) {
  const { supabase, claims } = await requireUser();
  const { error } = await supabase.from("reader_tool_entries").upsert({
    user_id: claims.sub,
    kind: KIND,
    entry_key: KEY,
    payload: progress,
    updated_at: new Date().toISOString(),
  }, { onConflict: "user_id,kind,entry_key" });
  if (error) throw new Error("Could not save onboarding progress.");
  revalidatePath("/welcome");
}

/** Goals save only when the reader explicitly submits their choices. */
export async function saveWelcomeGoals(form: FormData) {
  const annual = Number(form.get("books_target"));
  const daily = Number(form.get("daily_minutes_target"));
  const tracking = String(form.get("tracking_start_date") ?? "");
  const today = await localToday();
  const year = Number(today.slice(0, 4));
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(tracking) &&
    Number.isFinite(Date.parse(`${tracking}T00:00:00Z`)) &&
    new Date(`${tracking}T00:00:00Z`).toISOString().slice(0, 10) === tracking && tracking <= today;
  if (!Number.isInteger(annual) || annual < 1 || annual > 10000 ||
      !Number.isInteger(daily) || daily < 1 || daily > 1440 || !validDate)
    redirect("/welcome?error=goals");

  const { supabase, claims } = await requireUser();
  const updated = await supabase.from("profiles").update({
    tracking_start_date: tracking,
    tracking_start_goal_minutes: daily,
  }).eq("id", claims.sub).select("id").maybeSingle();
  if (updated.error || !updated.data) redirect("/welcome?error=save");
  const { error: annualError } = await supabase.from("reading_goals").upsert({
    user_id: claims.sub, year, books_target: annual, daily_minutes_target: daily,
  }, { onConflict: "user_id,year" });
  if (annualError) redirect("/welcome?error=save");
  const { error: dailyError } = await supabase.from("reading_goal_history").upsert({
    user_id: claims.sub, effective_date: today, target_minutes: daily,
  }, { onConflict: "user_id,effective_date" });
  if (dailyError) redirect("/welcome?error=save");
  await storeProgress({ version: 1, step: 2, done: false, skipped: false });
  revalidatePath("/insights");
  revalidatePath("/settings");
  redirect("/welcome");
}

/** Skip keeps the current step; returning to /welcome resumes it. */
export async function changeWelcomeProgress(form: FormData) {
  const intent = String(form.get("intent") ?? "");
  const { progress } = await loadWelcome();
  let next: Progress = progress;
  if (intent === "next") next = { ...progress, step: Math.min(4, progress.step + 1), skipped: false, done: false };
  else if (intent === "previous") next = { ...progress, step: Math.max(1, progress.step - 1), skipped: false, done: false };
  else if (intent === "skip") next = { ...progress, skipped: true, done: false };
  else if (intent === "complete") next = { ...progress, step: 4, done: true, skipped: false };
  else if (intent === "restart") next = { ...defaults };
  else redirect("/welcome");
  await storeProgress(next);
  redirect(intent === "skip" || intent === "complete" ? "/library" : "/welcome");
}
