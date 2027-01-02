import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { getFeedInputs, getFeedPage } from "@/data/feed";
import { decodeFeedCursor } from "@/lib/feed-cursor";
import { FEED_KINDS } from "@/lib/friend-feed";
import { guardApiRequest, jsonError } from "@/utils/api/route";

const params = z.object({
  cursor: z.string().max(600),
  type: z.enum(["all", ...FEED_KINDS]).default("all"),
  group: z.guid().optional(),
});

/**
 * GET /api/feed?cursor=…&type=…[&group=…] : the next page of the friends feed
 * or a group's activity ("Show older"). Who appears is decided in the database.
 */
export async function GET(request: NextRequest) {
  const guard = await guardApiRequest({ bucket: "feed", limit: 60, windowMs: 60_000 });
  if ("response" in guard) return guard.response;

  const parsed = params.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success || !decodeFeedCursor(parsed.data.cursor))
    return jsonError(400, "invalid_parameters", "That page of the feed isn't valid.");

  try {
    const { cursor, type, group } = parsed.data;
    const inputs = await getFeedInputs(group ?? null);
    if (!inputs) return jsonError(404, "not_found", "That group isn't available.");
    return NextResponse.json(await getFeedPage(inputs, { type, cursor }), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return jsonError(500, "feed_unavailable", "The feed couldn't be loaded. Try again.");
  }
}
