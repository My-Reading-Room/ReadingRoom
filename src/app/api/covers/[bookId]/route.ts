import { NextResponse } from "next/server";
import { z } from "zod";

import { fetchStoredCover } from "@/lib/remote-cover";
import { guardApiRequest } from "@/utils/api/route";
import { createClient } from "@/utils/supabase/server";

export const runtime = "nodejs";

/**
 * GET /api/covers/:bookId — reads the URL only from a book visible under RLS.
 * There is no arbitrary ?url= parameter and no redirect to the remote host.
 */
export async function GET(_request: Request, ctx: RouteContext<"/api/covers/[bookId]">) {
  const id = z.guid().safeParse((await ctx.params).bookId);
  if (!id.success) return new NextResponse(null, { status: 404 });
  const guard = await guardApiRequest({ bucket: "covers", limit: 120, windowMs: 60_000 });
  if ("response" in guard) return guard.response;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("user_books")
    .select("cover_url")
    .eq("id", id.data)
    .maybeSingle();
  // This query uses the reader's JWT and existing SELECT RLS, including share revocation.
  if (error || !data?.cover_url) return new NextResponse(null, { status: 404 });
  const cover = await fetchStoredCover(data.cover_url);
  if (!cover) return new NextResponse(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  // A fresh ArrayBuffer is compatible with Next.js BodyInit across TS/lib.dom versions.
  return new NextResponse(new Uint8Array(cover.bytes).buffer, {
    status: 200,
    headers: {
      "Content-Type": cover.contentType,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
