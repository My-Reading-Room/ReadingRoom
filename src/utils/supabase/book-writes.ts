import "server-only";

import {
  catalogIds,
  hasEditionIds,
  identityChanged,
  overridesFor,
  personalChanges,
  privateEditionMeta,
  type CatalogIds,
  type CatalogValues,
} from "@/lib/book-write";
import { EDITION_FIELDS } from "@/lib/edition-switch";
import type { UserBook, UserBookRow } from "@/lib/types";

import {
  catalogValues,
  createPrivateEdition,
  resolveEdition,
  resolveWorkEdition,
  type ProviderMeta,
} from "./catalog";
import type { createClient } from "./server";

/**
 * Saving a reader's book after the catalog split (#19). user_books is written
 * with the reader's own session, so row-level security still decides what they
 * may change; only the edition lookup goes through the catalog writer.
 */
type ReaderClient = Awaited<ReturnType<typeof createClient>>;
export type BookWriteResult = { error?: string };

const ALREADY_OWNED = "That edition is already in your library.";

/**
 * A book's note lives in book_private_notes, which only its owner can read
 * (friends can read user_books rows). Blank removes it.
 */
export async function saveNote(supabase: ReaderClient, userId: string, bookId: string, note: unknown) {
  const text = typeof note === "string" ? note.trim() : "";
  const { error } = text
    ? await supabase
        .from("book_private_notes")
        .upsert({ book_id: bookId, user_id: userId, note: text }, { onConflict: "book_id" })
    : await supabase.from("book_private_notes").delete().eq("book_id", bookId).eq("user_id", userId);
  return error;
}

/** The edition a desired record belongs on, plus that edition's catalog values. */
async function editionFor(
  desired: Partial<UserBook>,
  provider: ProviderMeta | null,
): Promise<{ editionId: string; catalog: CatalogValues | undefined }> {
  const ids = catalogIds(desired);
  const editionId = hasEditionIds(ids)
    ? await resolveEdition(ids, provider)
    : await createPrivateEdition(privateEditionMeta(desired));
  return { editionId, catalog: (await catalogValues([editionId])).get(editionId) };
}

/**
 * Apply `changes` (library_books field names) to one of the reader's books.
 * Starts from everything the book shows now, so switching editions never drops
 * a value: whatever differs from the new edition is kept as an override.
 */
export async function saveBook(
  supabase: ReaderClient,
  userId: string,
  book: UserBook,
  changes: Partial<UserBook>,
): Promise<BookWriteResult> {
  const desired = { ...book, ...changes };
  let editionId = book.edition_id;
  let catalog: CatalogValues | undefined;
  if (identityChanged(book, desired)) {
    ({ editionId, catalog } = await editionFor(desired, null));
  } else {
    catalog = (await catalogValues([editionId])).get(editionId);
  }
  const row: Partial<UserBookRow> = {
    ...personalChanges(changes),
    ...overridesFor(desired, catalog ?? {}),
    ...(editionId !== book.edition_id ? { edition_id: editionId } : {}),
  };
  const { error } = await supabase
    .from("user_books")
    .update(row)
    .eq("id", book.id)
    .eq("user_id", userId);
  if (error?.code === "23505") return { error: ALREADY_OWNED };
  if (error) return { error: "Could not save the book." };
  if ("notes" in changes && changes.notes !== book.notes) {
    if (await saveNote(supabase, userId, book.id, changes.notes))
      return { error: "The book was saved, but its note could not be." };
  }
  return {};
}

/** Metadata this server fetched from a provider, and the identifiers it fetched it by. */
export type ProviderBook = { ids: CatalogIds; meta: ProviderMeta };

/**
 * Add a book. With `provider` (add from search), the edition comes from the
 * identifiers the server looked up; otherwise from the book's own identifiers,
 * or a private edition. The reader's values become overrides where they differ.
 */
export async function addBook(
  supabase: ReaderClient,
  userId: string,
  book: Partial<UserBook> & { id: string },
  provider: ProviderBook | null = null,
): Promise<BookWriteResult> {
  let editionId: string;
  let catalog: CatalogValues | undefined;
  if (provider && hasEditionIds(provider.ids)) {
    editionId = await resolveEdition(provider.ids, provider.meta);
  } else if (provider?.ids.openlibrary_work) {
    editionId = await resolveWorkEdition(provider.ids.openlibrary_work, provider.meta);
  } else {
    ({ editionId, catalog } = await editionFor(book, null));
  }
  catalog ??= (await catalogValues([editionId])).get(editionId);
  const { error } = await supabase.from("user_books").insert({
    ...personalChanges(book),
    ...overridesFor(book, catalog ?? {}),
    id: book.id,
    user_id: userId,
    edition_id: editionId,
  });
  if (error?.code === "23505") return { error: ALREADY_OWNED };
  if (error) return { error: "Could not add the book. Try again." };
  if (book.notes?.trim() && (await saveNote(supabase, userId, book.id, book.notes)))
    return { error: "The book was added, but its note could not be saved." };
  return {};
}

/**
 * Move one of the reader's books to another edition of the same work, chosen
 * from the catalog and fetched by the server (`provider`). The new edition's
 * printing details replace any the reader had overridden; their title, author,
 * series and description stay. Sessions keep the edition they were logged in.
 */
export async function switchEdition(
  supabase: ReaderClient,
  userId: string,
  book: UserBook,
  provider: ProviderBook,
  currentPage: number,
): Promise<BookWriteResult & { editionId?: string }> {
  if (!hasEditionIds(provider.ids)) return { error: "That edition has no catalog identifier." };
  const editionId = await resolveEdition(provider.ids, provider.meta);
  if (editionId === book.edition_id) return { error: "Your book is already this edition." };
  const catalog = (await catalogValues([editionId])).get(editionId) ?? {};
  const desired: Partial<UserBook> = { ...book };
  for (const field of EDITION_FIELDS) delete desired[field];
  const { error } = await supabase
    .from("user_books")
    .update({
      ...overridesFor(desired, catalog),
      edition_id: editionId,
      current_page: currentPage,
    })
    .eq("id", book.id)
    .eq("user_id", userId);
  if (error?.code === "23505") return { error: ALREADY_OWNED };
  if (error) return { error: "Could not switch the edition." };
  return { editionId };
}
