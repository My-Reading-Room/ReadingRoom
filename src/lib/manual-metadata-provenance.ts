import "server-only";
import { requireUser } from "@/utils/supabase/server";

export async function getManualMetadataProvenance(bookId: string) {
  const { supabase, claims } = await requireUser();
  const { data } = await supabase.from("reader_tool_entries")
    .select("payload")
    .eq("user_id", claims.sub)
    .eq("kind", "plan")
    .eq("entry_key", `manual-metadata:${bookId}`)
    .maybeSingle();
  const raw = data?.payload;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const genres = typeof raw.genres === "string" ? raw.genres : "";
  const series = typeof raw.series === "string" ? raw.series : "";
  return genres || series ? { genres, series } : null;
}
