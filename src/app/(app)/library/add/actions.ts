"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";

import {
  newCatalogBook,
  newManualBook,
  type AddResult,
  type ManualBookInput,
} from "@/lib/book-add";
import { seriesMetadata } from "@/lib/series-insights";
import { clientToday } from "@/utils/client-date";
import { lookupSeriesOnServer, seriesChanges } from "@/utils/series-catalog-server";
import { providerIds, providerMeta } from "@/lib/book-write";
import { fetchCatalogBook } from "@/lib/catalog";
import type { UserBook } from "@/lib/types";
import { catalogServer } from "@/utils/catalog-server";
import { addBook, saveBook, type ProviderBook } from "@/utils/supabase/book-writes";
import { requireUser } from "@/utils/supabase/server";
import { revalidateShelf } from "@/utils/revalidate-shelf";

export type AddState = { error?: string };

/**
 * A catalog result chosen in the browser. Only its identifiers are used: the
 * server fetches the book again, so nothing the browser sends reaches the
 * shared catalog (#19, docs/CATALOG_SPLIT.md section 3).
 */
const catalogRef = z
  .object({
    kind: z.enum(["work", "edition"]),
    source: z.enum(["openlibrary", "googlebooks"]).optional(),
    key: z.string().max(80),
    edition_key: z
      .string()
      .regex(/^(\/books\/OL\d+M|google:[\w-]{1,40})$/)
      .optional()
      .or(z.literal("")),
  })
  .strip();

async function context() {
  const { supabase, claims } = await requireUser();
  const { data, count } = await supabase
    .from("library_books")
    .select("title,author,isbn", { count: "exact" })
    .eq("user_id", claims.sub);
  return { supabase, userId: claims.sub, existing: data ?? [], order: (count ?? 0) + 1 };
}

/** Added from Log Reading: go back there with the new book selected. */
const fromLog = (formData: FormData) => formData.get("from") === "log";

async function insertAndOpen(
  ctx: Awaited<ReturnType<typeof context>>,
  result: AddResult,
  provider: ProviderBook | null = null,
  backToLog = false,
): Promise<AddState> {
  if ("error" in result) return { error: result.error };
  // user_id always comes from the session (set by toLibraryBook from ctx.userId).
  const { error } = await addBook(
    ctx.supabase,
    ctx.userId,
    result.book as Partial<UserBook> & { id: string },
    provider,
  );
  if (error) return { error };
  revalidatePath("/library");
  revalidateShelf();
  // Legacy enrichOneSeriesOnAdd: once the response is sent, fill blank series
  // fields from List Of Books (when configured). Adding never waits on it.
  const { id } = result.book;
  after(async () => {
    try {
      const { data: book } = await ctx.supabase
        .from("library_books")
        .select("*")
        .eq("id", id)
        .eq("user_id", ctx.userId)
        .single();
      if (!book) return;
      const name = seriesMetadata(book).series_name;
      const details = await lookupSeriesOnServer(
        name ? { series: name } : { title: book.title, author: book.author },
      );
      if (!details || details === "unconfigured") return;
      const changes = seriesChanges(book, details);
      // Found by title or series name, so kept as this reader's overrides.
      if (changes) await saveBook(ctx.supabase, ctx.userId, book, changes);
    } catch {
      // The book is already added; series details can be looked up later.
    }
  });
  if (backToLog) {
    revalidatePath("/log");
    redirect(`/log?book=${id}`);
  }
  redirect(`/books/${id}?added=1`);
}

export async function addCatalogBook(_prev: AddState, formData: FormData): Promise<AddState> {
  let ref;
  try {
    ref = catalogRef.safeParse(JSON.parse(String(formData.get("edition") ?? "")));
  } catch {
    return { error: "Choose a book from the search results." };
  }
  if (!ref.success)
    return {
      error: "That catalog result couldn't be used. Try another edition or add it manually.",
    };
  const edition = await fetchCatalogBook(ref.data, catalogServer().googleKey);
  if (!edition)
    return {
      error: "That edition couldn't be loaded from the catalog. Try again or add it manually.",
    };
  const ctx = await context();
  const result = newCatalogBook(
    edition,
    {
      status: String(formData.get("status") ?? "tbr"),
      pages: String(formData.get("pages") ?? "").trim(),
    },
    {
      userId: ctx.userId,
      today: clientToday(formData.get("today")),
      existing: ctx.existing,
      order: ctx.order,
    },
  );
  return insertAndOpen(
    ctx,
    result,
    { ids: providerIds(edition), meta: providerMeta(edition) },
    fromLog(formData),
  );
}

const MANUAL_FIELDS: (keyof ManualBookInput)[] = [
  "title",
  "author",
  "pages",
  "isbn",
  "asin",
  "genres",
  "coverUrl",
  "year",
  "status",
];

export async function addManualBook(_prev: AddState, formData: FormData): Promise<AddState> {
  const ctx = await context();
  const input = Object.fromEntries(
    MANUAL_FIELDS.map((k) => [k, String(formData.get(k) ?? "")]),
  ) as ManualBookInput;
  const result = newManualBook(input, {
    userId: ctx.userId,
    today: clientToday(formData.get("today")),
    existing: ctx.existing,
    order: ctx.order,
  });
  return insertAndOpen(ctx, result, null, fromLog(formData));
}
