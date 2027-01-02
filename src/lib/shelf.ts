// Shelf style choices and visual book sizes (ported from legacy shelfBook()). Order and
// colours for the shelf on every page are in shelf-header.ts.

export type ShelfBook = {
  id: string;
  title: string;
  status: string;
  favorite: boolean;
  shelf_order: number | null;
  page_count: number | null;
  height_mm?: number | null;
  thickness_mm?: number | null;
};

export const SHELF_FINISHES = ["walnut", "oak", "slate"] as const;
export const SHELF_DISPLAY_MODES = ["mix", "covers", "spines"] as const;
export type ShelfPrefs = {
  finish: string;
  display_mode: string;
  /** The choice before items could be picked; read only while decor_items is null. */
  decor: string;
  /** Item ids from shelf-decor.ts; null until the reader first saves a choice. */
  decor_items: string[] | null;
  decor_amount: string;
};
export const DEFAULT_SHELF_PREFS: ShelfPrefs = {
  finish: "walnut",
  display_mode: "mix",
  decor: "cozy",
  decor_items: null,
  decor_amount: "some",
};

/**
 * Approximate *visual* size in px: from edition measurements when known,
 * otherwise from the page count. Purely decorative; never used as data.
 */
export function shelfBookSize(book: ShelfBook) {
  const pages = Number(book.page_count) || 0;
  const thickness = Math.max(
    9,
    Math.min(33, Math.round(book.thickness_mm ? Number(book.thickness_mm) * 0.62 : 9 + pages / 75)),
  );
  const height = Math.max(
    104,
    Math.min(
      158,
      Math.round(book.height_mm ? Number(book.height_mm) * 0.62 : 102 + Math.min(46, pages / 23)),
    ),
  );
  return { thickness, height };
}
