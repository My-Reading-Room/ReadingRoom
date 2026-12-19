import "server-only";

import { challengeStandings, type ChallengeRow, type Standings } from "@/lib/challenges";
import type { BookInput } from "@/lib/types";
import { localToday } from "@/utils/local-today";
import { requireUser } from "@/utils/supabase/server";

import { fetchAllRows } from "./fetch-all";

export type ChallengeView = ChallengeRow & {
  opponentName: string;
  /** False when you're no longer friends: their progress can't be read. */
  opponentVisible: boolean;
  standings: Standings;
};

const BOOK_COLUMNS =
  "id,user_id,work_id,title,status,started_on,finished_on,read_history,page_count,current_page";

/**
 * Your open challenges and your 10 most recent ended ones, with standings
 * worked out from both readers' books (friends can read each other's, so
 * nothing new is shared). Computed here; only the results reach the browser.
 */
export async function getChallenges(): Promise<ChallengeView[]> {
  const { supabase, claims } = await requireUser();
  const me = claims.sub;
  const columns =
    "id,creator_id,opponent_id,kind,year,target,work_id,book_title,book_author,start_date,created_at,ended_at,ended_by";
  const [open, ended] = await Promise.all([
    supabase
      .from("reading_challenges")
      .select(columns)
      .is("ended_at", null)
      .order("created_at", { ascending: false })
      .overrideTypes<ChallengeRow[], { merge: false }>(),
    supabase
      .from("reading_challenges")
      .select(columns)
      .not("ended_at", "is", null)
      .order("ended_at", { ascending: false })
      .limit(10)
      .overrideTypes<ChallengeRow[], { merge: false }>(),
  ]);
  if (open.error || ended.error) throw new Error("Could not load your challenges.");
  const rows = [...open.data, ...ended.data];
  if (!rows.length) return [];

  const others = [
    ...new Set(rows.map((c) => (c.creator_id === me ? c.opponent_id : c.creator_id))),
  ];
  const readers = [me, ...others];
  const [books, profiles, today] = await Promise.all([
    fetchAllRows<BookInput & { work_id: string | null }>((from, to) =>
      supabase
        .from("library_books")
        .select(BOOK_COLUMNS)
        .in("user_id", readers)
        .order("id")
        .range(from, to),
    ),
    supabase.from("profiles").select("id,display_name").in("id", others),
    localToday(),
  ]);
  if (profiles.error) throw new Error("Could not load your challenges.");
  const nameOf = new Map(profiles.data.map((p) => [p.id, p.display_name || "Reader"]));
  const booksOf = (id: string) => books.filter((b) => b.user_id === id);

  return rows.map((c) => {
    const other = c.creator_id === me ? c.opponent_id : c.creator_id;
    // A former friend's profile and books are hidden by RLS.
    const visible = nameOf.has(other);
    return {
      ...c,
      opponentName: nameOf.get(other) ?? "Former friend",
      opponentVisible: visible,
      standings: challengeStandings(c, booksOf(me), visible ? booksOf(other) : [], today),
    };
  });
}

/** Your books for the same-book picker: reading first, then want-to-read, then the rest. */
export async function getChallengeBookChoices(): Promise<
  { id: string; title: string; author: string | null; status: string | null }[]
> {
  const { supabase, claims } = await requireUser();
  const rows = await fetchAllRows<{
    id: string;
    title: string | null;
    author: string | null;
    status: string | null;
  }>((from, to) =>
    supabase
      .from("library_books")
      .select("id,title,author,status")
      .eq("user_id", claims.sub)
      .not("work_id", "is", null)
      .order("id")
      .range(from, to),
  );
  const rank: Record<string, number> = { reading: 0, tbr: 1 };
  return rows
    .map((b) => ({ ...b, title: b.title || "Untitled book" }))
    .sort(
      (a, b) =>
        (rank[a.status ?? ""] ?? 2) - (rank[b.status ?? ""] ?? 2) || a.title.localeCompare(b.title),
    );
}
