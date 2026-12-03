"use server";

import { z } from "zod";
import { fetchAllRows } from "@/data/fetch-all";
import { reviewItem, stageReview } from "@/data/reviewed-library";
import { catalogServer } from "@/utils/catalog-server";
import { requireUser } from "@/utils/supabase/server";
import { rateLimit } from "@/utils/api/rate-limit";
import { isbn13ForEdition } from "@/lib/chapter-sourcing";
import { getEditions, lookupISBNMetadata, searchCatalog, type CatalogBook } from "@/lib/catalog";
import { editionBlockReason, editionFields, sameCatalogWork } from "@/lib/edition-switch";
import { parseSeriesFromTitle } from "@/lib/series-insights";

const selectedEdition = z.object({
  key: z.string().max(150),
  work: z
    .string()
    .regex(/^\/works\/OL\d+W$/)
    .optional(),
  isbn: z.string().max(20).optional(),
  replaceCover: z.boolean(),
});
const keyOf = (edition: CatalogBook) => edition.edition_key ?? edition.key;

export async function previewEditionSwitch(id: string, raw: unknown) {
  const requested = selectedEdition.safeParse(raw);
  if (!requested.success || !z.guid().safeParse(id).success)
    return { error: "Choose an edition from the catalog." };
  const { supabase, claims } = await requireUser();
  const limit = rateLimit(`edition-review:${claims.sub}`, { limit: 20, windowMs: 60_000 });
  if (!limit.ok) return { error: "Too many edition lookups. Try again in a minute." };
  const { data: book } = await supabase
    .from("user_books")
    .select("*")
    .eq("id", id)
    .eq("user_id", claims.sub)
    .maybeSingle();
  if (!book) return { error: "This book is unavailable." };
  const { key, work, isbn, replaceCover } = requested.data;
  const { googleKey } = catalogServer();
  let edition: CatalogBook | undefined;
  try {
    const title = parseSeriesFromTitle(book.title)?.title ?? book.title;
    const works = book.work_key ? [] : await searchCatalog(`${title} ${book.author}`, googleKey);
    const allowedWork =
      book.work_key === work ||
      works.some((result) => sameCatalogWork(book, result) && result.key === work);
    if (work && allowedWork) {
      const editions = await getEditions({ kind: "work", key: work, title, author: book.author });
      edition = editions.find((e) => keyOf(e) === key);
    }
    if (!edition && isbn && isbn13ForEdition(isbn)) {
      const exact = await lookupISBNMetadata(isbn, googleKey);
      const confirmed =
        exact &&
        (sameCatalogWork(book, exact) ||
          works.some((w) => sameCatalogWork(book, w) && w.key === exact.work_key));
      if (exact && confirmed && isbn13ForEdition(exact.isbn) === isbn13ForEdition(isbn))
        edition = exact;
    }
  } catch {
    return { error: "The catalog could not verify this edition. Try again later." };
  }
  if (!edition || edition.kind !== "edition")
    return { error: "The catalog could not verify that this edition belongs to the same book." };
  const [sessions, chapters] = await Promise.all([
    fetchAllRows((from, to) =>
      supabase
        .from("reading_sessions")
        .select("id,log_type,start_page,end_page,pages_read,read_number")
        .eq("user_id", claims.sub)
        .eq("user_book_id", book.id)
        .order("id")
        .range(from, to),
    ),
    supabase
      .from("chapter_boundaries")
      .select("id")
      .eq("user_id", claims.sub)
      .eq("user_book_id", book.id)
      .limit(1),
  ]);
  if (chapters.error) return { error: "Could not check exact chapter maps." };
  const fields = editionFields(book, edition, replaceCover);
  const reason = editionBlockReason(
    book,
    sessions,
    Boolean(chapters.data?.length),
    fields.page_count,
  );
  if (reason) return { error: reason };
  const isbnKey = isbn13ForEdition(fields.isbn);
  const duplicate = isbnKey
    ? await fetchAllRows((from, to) =>
        supabase
          .from("user_books")
          .select("id,isbn")
          .eq("user_id", claims.sub)
          .neq("id", id)
          .not("isbn", "is", null)
          .order("id")
          .range(from, to),
      )
    : [];
  if (duplicate.some((other) => isbn13ForEdition(other.isbn) === isbnKey)) {
    return {
      error:
        "You already have this edition on a different book record. Review both books before switching.",
    };
  }
  const batch = crypto.randomUUID();
  const item = reviewItem(
    batch,
    "edition",
    `${edition.source === "openlibrary" ? "Open Library" : "Google Books"} · verified edition`,
    book,
    fields,
  );
  if (!item) return { error: "This edition is already saved with those details." };
  return { items: await stageReview(supabase, [item]), historyCount: sessions.length };
}
