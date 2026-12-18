import "server-only";

import { requireUser } from "@/utils/supabase/server";

import { fetchAllRows } from "./fetch-all";

export type ReaderShelf = {
  id: string;
  name: string;
  description: string | null;
  bookCount: number;
};

/** The signed-in reader's shelves (owner-only by RLS), and which books are on each. */
export async function getMyShelves(): Promise<{
  shelves: ReaderShelf[];
  /** Book id → the shelves it's on. */
  shelvesByBook: Record<string, string[]>;
}> {
  const { supabase, claims } = await requireUser();
  const [shelves, links] = await Promise.all([
    supabase
      .from("reader_shelves")
      .select("id,name,description")
      .eq("user_id", claims.sub)
      .order("name"),
    fetchAllRows((from, to) =>
      supabase
        .from("reader_shelf_books")
        .select("shelf_id,book_id")
        .eq("user_id", claims.sub)
        .order("shelf_id")
        .order("book_id")
        .range(from, to),
    ),
  ]);
  if (shelves.error) throw new Error("Could not load your shelves.");
  const shelvesByBook: Record<string, string[]> = {};
  const counts = new Map<string, number>();
  for (const { shelf_id, book_id } of links) {
    (shelvesByBook[book_id] ??= []).push(shelf_id);
    counts.set(shelf_id, (counts.get(shelf_id) ?? 0) + 1);
  }
  return {
    shelves: shelves.data.map((s) => ({ ...s, bookCount: counts.get(s.id) ?? 0 })),
    shelvesByBook,
  };
}
