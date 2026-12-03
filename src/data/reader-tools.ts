import "server-only";

import { fetchAllRows } from "@/data/fetch-all";
import { requireUser } from "@/utils/supabase/server";
import type { Tables } from "@/types/database";

export type ReaderEntry = Tables<"reader_tool_entries">;
export async function getReaderEntries(kind: string) {
  const { supabase, claims } = await requireUser();
  return fetchAllRows((from, to) =>
    supabase
      .from("reader_tool_entries")
      .select("*")
      .eq("user_id", claims.sub)
      .eq("kind", kind)
      .order("entry_key")
      .range(from, to),
  );
}
