import "server-only";

import { fetchAllRows } from "@/data/fetch-all";
import {
  fieldDiff,
  type ChangeFields,
  type ChangeKind,
  type ShelfEntry,
} from "@/lib/library-changes";
import type { UserBook } from "@/lib/types";
import type { TablesInsert } from "@/types/database";
import { requireUser } from "@/utils/supabase/server";

export async function reviewLibrary() {
  const { supabase, claims } = await requireUser();
  const books = await fetchAllRows<UserBook>((from, to) =>
    supabase.from("user_books").select("*").eq("user_id", claims.sub).order("id").range(from, to),
  );
  return { supabase, userId: claims.sub, books };
}

export function reviewItem(
  batch: string,
  kind: ChangeKind,
  source: string,
  book: UserBook | null,
  proposed: ChangeFields,
  shelves: ShelfEntry[] = [],
): TablesInsert<"library_change_items"> | null {
  const diff = fieldDiff(book ?? {}, proposed);
  if (!Object.keys(diff.after_fields).length && !shelves.length) return null;
  return {
    ...diff,
    batch_id: batch,
    kind,
    source,
    create_book: !book,
    book_id: book?.id ?? crypto.randomUUID(),
    book_label: book?.title ?? String(proposed.title ?? ""),
    shelf_entries: shelves,
    expected_updated_at: kind === "dates" || kind === "edition" ? book?.updated_at : undefined,
  };
}

export async function stageReview(
  supabase: Awaited<ReturnType<typeof requireUser>>["supabase"],
  items: (TablesInsert<"library_change_items"> | null)[],
) {
  const proposals = items.filter((item) => item !== null);
  if (!proposals.length) return [];
  const { data, error } = await supabase
    .from("library_change_items")
    .upsert(proposals, { onConflict: "user_id,batch_id,book_id", ignoreDuplicates: true })
    .select("*");
  if (error) throw new Error("Could not save the preview. No library changes were applied.");
  return data;
}
