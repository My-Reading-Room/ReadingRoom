"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { fetchCatalogBook, getEditions, searchCatalog, type CatalogBook } from "@/lib/catalog";
import { providerIds, providerMeta } from "@/lib/book-write";
import { pageAfterSwitch, sameWork } from "@/lib/edition-switch";
import { parseSeriesFromTitle } from "@/lib/series-insights";
import { rateLimit } from "@/utils/api/rate-limit";
import { catalogServer } from "@/utils/catalog-server";
import { switchEdition } from "@/utils/supabase/book-writes";
import { requireUser } from "@/utils/supabase/server";
import { revalidateShelf } from "@/utils/revalidate-shelf";

/** One edition the reader can switch to (Open Library editions of this work). */
export type EditionChoice = {
  key: string;
  isbn: string | null;
  publisher: string | null;
  year: number | null;
  pages: number | null;
  binding: string | null;
  cover: string | null;
  title: string;
};

async function ownBook(id: string) {
  if (!z.guid().safeParse(id).success) return null;
  const { supabase, claims } = await requireUser();
  const { data } = await supabase
    .from("library_books")
    .select("*")
    .eq("id", id)
    .eq("user_id", claims.sub)
    .maybeSingle();
  return data ? { supabase, userId: claims.sub, book: data } : null;
}

const limited = (userId: string) =>
  !rateLimit(`edition-switch:${userId}`, { limit: 20, windowMs: 60_000 }).ok;

/** Other editions of this book's work, from Open Library. */
export async function listEditions(
  bookId: string,
): Promise<{ editions?: EditionChoice[]; error?: string }> {
  const owned = await ownBook(bookId);
  if (!owned) return { error: "Only the owner can change this book's edition." };
  if (limited(owned.userId)) return { error: "Too many edition lookups. Try again in a minute." };
  const { book } = owned;
  try {
    let work = book.work_key;
    if (!work) {
      // No work on file: find it by title and author, and accept only an exact match.
      const title = parseSeriesFromTitle(book.title)?.title ?? book.title;
      const results = await searchCatalog(`${title} ${book.author}`, catalogServer().googleKey);
      work =
        results.find((r) => r.kind === "work" && r.source === "openlibrary" && sameWork(book, r))
          ?.key ?? null;
    }
    if (!work)
      return {
        error:
          "Couldn't find this book's other editions in Open Library. You can still change its ISBN under Book details.",
      };
    const editions = await getEditions({
      kind: "work",
      key: work,
      title: book.title,
      author: book.author,
    });
    const current = book.edition_key;
    return {
      editions: editions
        .filter(
          (e) =>
            /^\/books\/OL\d+M$/.test(e.edition_key ?? e.key) &&
            (e.edition_key ?? e.key) !== current,
        )
        .slice(0, 40)
        .map((e) => ({
          key: e.edition_key ?? e.key,
          isbn: e.isbn || null,
          publisher: e.publisher || null,
          year: e.edition_year ?? e.published_year,
          pages: e.page_count,
          binding: e.binding,
          cover: e.cover_url || null,
          title: e.title,
        })),
    };
  } catch {
    return { error: "The catalog didn't respond. Try again later." };
  }
}

export type SwitchState = { error?: string; message?: string };

/**
 * Switch to a chosen edition. The edition is fetched again here by its own key
 * (nothing from the browser reaches the shared catalog) and must be the same
 * work as the book.
 */
export async function switchToEdition(_prev: SwitchState, form: FormData): Promise<SwitchState> {
  const bookId = String(form.get("bookId") ?? "");
  const key = z
    .string()
    .regex(/^\/books\/OL\d+M$/)
    .safeParse(form.get("editionKey"));
  if (!key.success) return { error: "Choose an edition from the list." };
  const owned = await ownBook(bookId);
  if (!owned) return { error: "Only the owner can change this book's edition." };
  if (limited(owned.userId)) return { error: "Too many edition changes. Try again in a minute." };
  let edition: CatalogBook | null;
  try {
    edition = await fetchCatalogBook({ kind: "edition", key: key.data }, catalogServer().googleKey);
  } catch {
    edition = null;
  }
  if (!edition || edition.kind !== "edition")
    return { error: "That edition couldn't be loaded from Open Library. Try again later." };
  if (!sameWork(owned.book, edition))
    return { error: "That edition doesn't look like the same book, so it wasn't switched." };
  const page = pageAfterSwitch(owned.book, form.get("currentPage"), edition.page_count);
  if ("error" in page) return { error: page.error };
  const result = await switchEdition(
    owned.supabase,
    owned.userId,
    owned.book,
    { ids: providerIds(edition), meta: providerMeta(edition) },
    page.page,
  );
  if (result.error) return { error: result.error };
  revalidatePath(`/books/${owned.book.id}`);
  revalidatePath("/library");
  revalidateShelf();
  const label = [edition.publisher, edition.edition_year, edition.binding]
    .filter(Boolean)
    .join(" ");
  return {
    message: `Switched to ${label || "the new edition"}. Earlier sessions keep the edition they were read in.`,
  };
}
