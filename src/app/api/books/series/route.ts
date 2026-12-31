import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { seriesMetadata } from "@/lib/series-insights";
import { seriesWithShelf, type ShelfBook } from "@/lib/series-shelf";
import { guardApiRequest, jsonError } from "@/utils/api/route";
import { seriesView } from "@/utils/catalog-server";
import { createClient } from "@/utils/supabase/server";

const bookId = z.guid();

/**
 * GET /api/books/series?book=… : the series a book belongs to, in reading order, with the
 * signed-in reader's own copies marked. The book must be one the reader may see (RLS).
 */
export async function GET(request: NextRequest) {
  const guard = await guardApiRequest({ bucket: "books-series", limit: 30, windowMs: 60_000 });
  if ("response" in guard) return guard.response;
  const id = bookId.safeParse(request.nextUrl.searchParams.get("book"));
  if (!id.success) return jsonError(400, "invalid_parameters", "Choose a valid book.");

  const supabase = await createClient();
  const { data: book } = await supabase
    .from("library_books")
    .select("id,title,author,isbn,series_name,series_number")
    .eq("id", id.data)
    .maybeSingle();
  if (!book) return jsonError(404, "not_found", "That book isn't available.");

  const name = seriesMetadata(book).series_name;
  const view = await seriesView({ isbn: book.isbn, name, author: book.author });
  if (!view) return NextResponse.json({ series: null });

  const { data: shelf } = await supabase
    .from("library_books")
    .select("id,title,author,status,series_name,series_number")
    .eq("user_id", guard.userId);
  return NextResponse.json({
    series: {
      name: view.name,
      total: view.total,
      completed: view.completed,
      rows: seriesWithShelf(view, (shelf ?? []) as ShelfBook[], book.id),
    },
  });
}
