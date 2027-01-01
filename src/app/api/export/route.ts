// Download the signed-in reader's own data (#16): ?format=json (full backup) or csv (books).
import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";

import { fetchAllRows } from "@/data/fetch-all";
import { booksToCsv } from "@/lib/export";
import { guardApiRequest, jsonError } from "@/utils/api/route";
import { createClient } from "@/utils/supabase/server";

/**
 * Tables in the JSON backup beyond books: the column that names the owner, and
 * a stable order for paging. Every query is scoped to the reader's own rows.
 */
const OWN_TABLES = {
  sessions: ["reading_sessions", "user_id", "id"],
  sessionNotes: ["reading_session_private_notes", "user_id", "session_id"],
  goals: ["reading_goals", "user_id", "year"],
  goalHistory: ["reading_goal_history", "user_id", "effective_date"],
  reviews: ["book_reviews", "user_id", "book_id"],
  myShelves: ["reader_shelves", "user_id", "id"],
  myShelfBooks: ["reader_shelf_books", "user_id", "shelf_id,book_id"],
  readingPlans: ["reading_plans", "user_id", "book_id"],
  likes: ["feed_likes", "user_id", "id"],
  comments: ["feed_comments", "user_id", "id"],
  groupsOwned: ["reading_groups", "owner_id", "id"],
  groupMemberships: ["reading_group_members", "user_id", "group_id"],
  groupPosts: ["reading_group_posts", "user_id", "id"],
  challengesCreated: ["reading_challenges", "creator_id", "id"],
  challengesReceived: ["reading_challenges", "opponent_id", "id"],
} as const;

export async function GET(request: NextRequest) {
  const guard = await guardApiRequest({ bucket: "export", limit: 10, windowMs: 60_000 });
  if ("response" in guard) return guard.response;
  const format = request.nextUrl.searchParams.get("format");
  if (format !== "json" && format !== "csv")
    return jsonError(400, "invalid_parameters", "Choose json or csv.");

  const supabase = await createClient();
  const me = guard.userId;
  // Table names vary per call, so this helper uses the untyped client; rows pass through as-is.
  const db = supabase as unknown as SupabaseClient;
  const own = (table: string, owner: string, orderBy: string) =>
    fetchAllRows<unknown>((from, to) =>
      orderBy
        .split(",")
        .reduce((query, column) => query.order(column), db.from(table).select("*").eq(owner, me))
        .range(from, to),
    );
  const today = new Date().toISOString().slice(0, 10);
  const headers = (name: string, type: string) => ({
    "Content-Type": type,
    "Content-Disposition": `attachment; filename="${name}"`,
    "Cache-Control": "private, no-store",
  });

  // What the reader sees: their overrides, else the shared catalog values (#19).
  const books = (await own("library_books", "user_id", "id")) as Record<string, unknown>[];
  if (format === "csv") {
    return new NextResponse(booksToCsv(books), {
      headers: headers(`reading-room-books-${today}.csv`, "text/csv; charset=utf-8"),
    });
  }
  const entries = Object.entries(OWN_TABLES);
  const [tables, profile, shelf, friends, friendCodes, sentFriendRequests] = await Promise.all([
    Promise.all(entries.map(([, [table, owner, orderBy]]) => own(table, owner, orderBy))),
    supabase
      .from("profiles")
      .select("*")
      .eq("id", me)
      .single()
      .then((r) => r.data),
    supabase
      .from("shelf_settings")
      .select("*")
      .eq("user_id", me)
      .maybeSingle()
      .then((r) => r.data),
    supabase.rpc("my_friendships").then((r) => r.data ?? []),
    supabase.rpc("my_friend_invites").then((r) => r.data ?? []),
    supabase.rpc("my_sent_friend_email_requests").then((r) => r.data ?? []),
  ]);
  const backup = {
    exported_at: new Date().toISOString(),
    profile,
    books,
    shelf,
    ...Object.fromEntries(entries.map(([name], i) => [name, tables[i]])),
    friends,
    friendCodes,
    sentFriendRequests,
  };
  return new NextResponse(JSON.stringify(backup, null, 2), {
    headers: headers(`reading-room-backup-${today}.json`, "application/json"),
  });
}
