import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { guardApiRequest, jsonError } from "@/utils/api/route";
import { editionsOf } from "@/utils/catalog-server";

const params = z.object({
  // Only Open Library work keys or Hardcover book ids, so the request can't be steered elsewhere.
  work: z.string().regex(/^(\/works\/OL\d{1,12}W|hardcover:\d{1,12})$/),
  title: z.string().trim().max(300).default(""),
  author: z.string().trim().max(300).default(""),
});

/** GET /api/books/editions?work=…&title=…&author=… : editions of an Open Library work or Hardcover book. */
export async function GET(request: NextRequest) {
  const guard = await guardApiRequest({ bucket: "books-editions", limit: 30, windowMs: 60_000 });
  if ("response" in guard) return guard.response;

  const parsed = params.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) return jsonError(400, "invalid_parameters", "Choose a valid catalog work.");

  try {
    const { work, title, author } = parsed.data;
    const editions = await editionsOf({ key: work, title, author });
    return NextResponse.json({ editions });
  } catch {
    return jsonError(502, "catalog_unavailable", "The book catalog is temporarily unavailable.");
  }
}
