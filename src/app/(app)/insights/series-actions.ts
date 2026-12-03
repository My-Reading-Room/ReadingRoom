"use server";

import { revalidatePath } from "next/cache";

import { fetchAllRows } from "@/data/fetch-all";
import { seriesMetadata } from "@/lib/series-insights";
import { SERIES_LIFECYCLE, seriesKey, type SeriesPreference } from "@/lib/series-preferences";
import { requireUser } from "@/utils/supabase/server";

type Result = { error: string } | { preference: SeriesPreference };

export async function saveSeriesPreference(input: {
  name: string;
  status: string;
  hidden: boolean;
  source?: string;
}): Promise<Result> {
  const key = typeof input?.name === "string" ? seriesKey(input.name) : "";
  if (
    !key ||
    key.length > 500 ||
    input.name.length > 500 ||
    !Object.hasOwn(SERIES_LIFECYCLE, input.status) ||
    typeof input.hidden !== "boolean" ||
    (input.source !== undefined && (typeof input.source !== "string" || input.source.length > 500))
  )
    return { error: "Choose a series and a valid lifecycle status." };

  const { supabase, claims } = await requireUser();
  const books = await fetchAllRows((from, to) =>
    supabase
      .from("user_books")
      .select("title,series_name,series_number,series_total")
      .eq("user_id", claims.sub)
      .order("id")
      .range(from, to),
  );
  const series = books
    .map(seriesMetadata)
    .find(
      (entry) =>
        entry.series_name && entry.series_number != null && seriesKey(entry.series_name) === key,
    );
  if (!series?.series_name) return { error: "This series is no longer in your library." };

  if (input.source !== undefined && input.source !== key) {
    const { data, error } = await supabase.rpc("move_series_preference", {
      p_source: input.source,
      p_target: key,
      p_target_name: series.series_name,
    });
    if (error || !data) return { error: "Could not move those series preferences." };
  } else {
    const { error } = await supabase.from("series_preferences").upsert({
      user_id: claims.sub,
      series_key: key,
      series_name: series.series_name,
      status: input.status,
      hidden: input.hidden,
    });
    if (error) return { error: "Could not save the series preferences." };
  }
  const { data, error } = await supabase
    .from("series_preferences")
    .select("series_key,series_name,status,hidden")
    .eq("user_id", claims.sub)
    .eq("series_key", key)
    .single();
  if (error || !data) return { error: "Could not reload the saved series preferences." };
  revalidatePath("/insights");
  return { preference: data };
}
