"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { parseShelf, SHELF_BULK_MAX } from "@/lib/reader-shelves";
import { requireUser } from "@/utils/supabase/server";

export type ShelfActionState = { error?: string; message?: string };

const DUPLICATE = "23505";

function refresh(bookIds: string[] = []) {
  revalidatePath("/library");
  revalidatePath("/library/shelves");
  for (const id of bookIds.slice(0, 20)) revalidatePath(`/books/${id}`);
}

/** Create a shelf. */
export async function createShelf(
  _prev: ShelfActionState,
  form: FormData,
): Promise<ShelfActionState> {
  const parsed = parseShelf({ name: form.get("name"), description: form.get("description") });
  if ("error" in parsed) return { error: parsed.error };
  const { supabase, claims } = await requireUser();
  const { error } = await supabase
    .from("reader_shelves")
    .insert({ user_id: claims.sub, ...parsed.shelf });
  if (error?.code === DUPLICATE) return { error: "You already have a shelf with that name." };
  if (error) return { error: "Could not create the shelf." };
  refresh();
  return { message: `Created “${parsed.shelf.name}”.` };
}

/** Rename a shelf or change its description. */
export async function updateShelf(
  _prev: ShelfActionState,
  form: FormData,
): Promise<ShelfActionState> {
  const id = z.guid().safeParse(form.get("shelfId"));
  if (!id.success) return { error: "Unknown shelf." };
  const parsed = parseShelf({ name: form.get("name"), description: form.get("description") });
  if ("error" in parsed) return { error: parsed.error };
  const { supabase, claims } = await requireUser();
  const { data, error } = await supabase
    .from("reader_shelves")
    .update(parsed.shelf)
    .eq("id", id.data)
    .eq("user_id", claims.sub)
    .select("id");
  if (error?.code === DUPLICATE) return { error: "You already have a shelf with that name." };
  if (error || !data?.length) return { error: "Could not save the shelf." };
  refresh();
  return { message: "Shelf saved." };
}

/** Delete a shelf. Its books stay in the library. */
export async function deleteShelf(shelfId: string): Promise<ShelfActionState> {
  if (!z.guid().safeParse(shelfId).success) return { error: "Unknown shelf." };
  const { supabase, claims } = await requireUser();
  const { data, error } = await supabase
    .from("reader_shelves")
    .delete()
    .eq("id", shelfId)
    .eq("user_id", claims.sub)
    .select("name");
  if (error || !data?.length) return { error: "Could not delete the shelf." };
  refresh();
  return { message: `Deleted “${data[0].name}”. Its books are still in your library.` };
}

const bulk = z.discriminatedUnion("action", [
  z.object({
    action: z.enum(["add", "remove"]),
    shelfId: z.guid(),
    bookIds: z.array(z.guid()).min(1).max(SHELF_BULK_MAX),
  }),
  z.object({
    action: z.literal("move"),
    fromShelfId: z.guid(),
    shelfId: z.guid(),
    bookIds: z.array(z.guid()).min(1).max(SHELF_BULK_MAX),
  }),
]);

/** Add selected books to a shelf, take them off one, or move them between two. */
export async function shelveBooks(input: unknown): Promise<ShelfActionState> {
  const parsed = bulk.safeParse(input);
  if (!parsed.success) return { error: "Choose some books and a shelf." };
  const request = parsed.data;
  const { supabase, claims } = await requireUser();
  const books = [...new Set(request.bookIds)];
  const plural = (n: number) => `${n} book${n === 1 ? "" : "s"}`;

  if (request.action === "move") {
    if (request.fromShelfId === request.shelfId)
      return { error: "Choose a different shelf to move to." };
    const { data, error } = await supabase.rpc("move_shelf_books", {
      p_book_ids: books,
      p_from: request.fromShelfId,
      p_to: request.shelfId,
    });
    if (error) return { error: "Could not move those books." };
    refresh(books);
    return { message: `Moved ${plural(data ?? 0)}.` };
  }
  if (request.action === "add") {
    // RLS refuses anyone else's shelf or books; ignoring duplicates keeps it idempotent.
    const { data, error } = await supabase
      .from("reader_shelf_books")
      .upsert(
        books.map((book_id) => ({ shelf_id: request.shelfId, book_id, user_id: claims.sub })),
        { onConflict: "shelf_id,book_id", ignoreDuplicates: true },
      )
      .select("book_id");
    if (error) return { error: "Could not add those books to the shelf." };
    refresh(books);
    const added = data?.length ?? 0;
    return {
      message:
        `Added ${plural(added)}.` +
        (added < books.length ? ` ${books.length - added} already on it.` : ""),
    };
  }
  const { data, error } = await supabase
    .from("reader_shelf_books")
    .delete()
    .eq("shelf_id", request.shelfId)
    .eq("user_id", claims.sub)
    .in("book_id", books)
    .select("book_id");
  if (error) return { error: "Could not take those books off the shelf." };
  refresh(books);
  return { message: `Removed ${plural(data?.length ?? 0)} from the shelf.` };
}

/** Put one book on exactly these shelves (from the book page). */
export async function setBookShelves(
  bookId: string,
  shelfIds: string[],
): Promise<ShelfActionState> {
  const parsed = z
    .object({ bookId: z.guid(), shelfIds: z.array(z.guid()).max(1000) })
    .safeParse({ bookId, shelfIds });
  if (!parsed.success) return { error: "Unknown book or shelf." };
  const { supabase, claims } = await requireUser();
  const { data: current, error } = await supabase
    .from("reader_shelf_books")
    .select("shelf_id")
    .eq("book_id", parsed.data.bookId)
    .eq("user_id", claims.sub);
  if (error) return { error: "Could not load this book's shelves." };
  const want = new Set(parsed.data.shelfIds);
  const have = new Set(current.map((r) => r.shelf_id));
  const add = [...want].filter((id) => !have.has(id));
  const remove = [...have].filter((id) => !want.has(id));
  if (add.length) {
    const { error: addError } = await supabase
      .from("reader_shelf_books")
      .insert(
        add.map((shelf_id) => ({ shelf_id, book_id: parsed.data.bookId, user_id: claims.sub })),
      );
    if (addError) return { error: "Could not add the book to those shelves." };
  }
  if (remove.length) {
    const { error: removeError } = await supabase
      .from("reader_shelf_books")
      .delete()
      .eq("book_id", parsed.data.bookId)
      .eq("user_id", claims.sub)
      .in("shelf_id", remove);
    if (removeError) return { error: "Could not take the book off those shelves." };
  }
  refresh([parsed.data.bookId]);
  return { message: "Shelves saved." };
}
