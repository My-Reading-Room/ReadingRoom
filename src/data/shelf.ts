import "server-only";

import { DEFAULT_SHELF_PREFS, type ShelfPrefs } from "@/lib/shelf";
import type { HeaderBook } from "@/lib/shelf-header";
import { requireUser } from "@/utils/supabase/server";

import { fetchAllRows } from "./fetch-all";
import { getLibrary } from "./library";

/**
 * The saved style, or the defaults. Every column is read (the row is tiny) rather
 * than named, so the wood and covers still load where the newest column is missing.
 */
const withDefaults = (saved: Partial<ShelfPrefs> | null): ShelfPrefs => ({
  ...DEFAULT_SHELF_PREFS,
  ...saved,
});

/** Books plus the owner's shelf style (defaults when none saved yet). */
export async function getShelfData(ownerId?: string) {
  const { supabase, claims } = await requireUser();
  const owner = ownerId ?? claims.sub;
  const [{ books, editable }, { data: prefs }] = await Promise.all([
    getLibrary(owner),
    supabase.from("shelf_settings").select("*").eq("user_id", owner).maybeSingle(),
  ]);
  return { books, editable, prefs: withDefaults(prefs) };
}

/** The signed-in reader's shelf style for the Settings form (defaults when none saved). */
export async function getShelfPrefs(): Promise<ShelfPrefs> {
  const { supabase, claims } = await requireUser();
  const { data } = await supabase
    .from("shelf_settings")
    .select("*")
    .eq("user_id", claims.sub)
    .maybeSingle();
  return withDefaults(data);
}

// Only what a spine, cover or stack row shows; getLibrary() loads 24 columns plus sessions.
const SHELF_COLUMNS =
  "id,title,author,genres,status,favorite,page_count,current_page," +
  "shelf_order,cover_url,height_mm,thickness_mm";

export type ShelfChromeData = {
  books: HeaderBook[];
  prefs: ShelfPrefs;
  name: string;
  /** The reader's chosen animal (null shows initials). */
  avatar?: string | null;
  /** Suspense fallback: draw the board but claim nothing about the library yet. */
  loading?: boolean;
};

/**
 * Everything the shelf on every page needs, for the signed-in reader only.
 * Never throws: a failed load shows an empty shelf rather than breaking the page.
 */
export async function getShelfBooks(): Promise<ShelfChromeData> {
  const { supabase, claims } = await requireUser();
  try {
    const [books, { data: prefs }, { data: profile }] = await Promise.all([
      fetchAllRows((from, to) =>
        supabase
          .from("library_books")
          .select(SHELF_COLUMNS)
          .eq("user_id", claims.sub)
          .order("shelf_order")
          .order("id")
          .range(from, to)
          .overrideTypes<HeaderBook[], { merge: false }>(),
      ),
      supabase.from("shelf_settings").select("*").eq("user_id", claims.sub).maybeSingle(),
      supabase.from("profiles").select("display_name,avatar").eq("id", claims.sub).maybeSingle(),
    ]);
    return {
      books,
      prefs: withDefaults(prefs),
      name: profile?.display_name?.trim() || "Reader",
      avatar: profile?.avatar ?? null,
    };
  } catch (error) {
    console.error("Shelf failed to load", error);
    return { books: [], prefs: DEFAULT_SHELF_PREFS, name: "Reader" };
  }
}
