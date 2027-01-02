// What can stand between the books on the shelf, and where it goes. Drawings are
// in public/shelf/<id>.svg, except the orange cat and leafy plant, which
// ShelfDecor.tsx draws because they change with the season. The window isn't a
// choice: it has its own spot on every shelf, so everyone sees the time and season. The database checks
// only the format of a name, so adding an item is its SVG plus a line here.
import type { ShelfPrefs } from "./shelf";

/**
 * Sizes are px on the laptop shelf, where books stand 140 to 181 tall. Objects are
 * sized against the books and each other (a teacup is small, a globe is not), eased
 * toward the middle so small things can still be made out.
 */
export const SHELF_ITEM_KINDS = [
  {
    title: "Cats",
    items: [
      { id: "cat", label: "Orange cat", width: 128, height: 72 },
      { id: "catblack", label: "Black cat", width: 84, height: 122 },
      { id: "cattuxedo", label: "Tuxedo cat", width: 82, height: 120 },
      { id: "catcalico", label: "Calico cat", width: 81, height: 118 },
      { id: "catsiamese", label: "Siamese cat", width: 84, height: 122 },
      { id: "catgray", label: "Sleeping gray cat", width: 133, height: 68 },
    ],
  },
  {
    title: "Big dogs",
    items: [
      { id: "dogretriever", label: "Golden retriever", width: 158, height: 112 },
      { id: "dogshepherd", label: "German shepherd", width: 111, height: 166 },
      { id: "doglab", label: "Black Lab", width: 110, height: 162 },
      { id: "dogdalmatian", label: "Dalmatian", width: 111, height: 164 },
    ],
  },
  {
    title: "Small dogs",
    items: [
      { id: "dogcorgi", label: "Corgi", width: 90, height: 100 },
      { id: "dogdachshund", label: "Dachshund", width: 154, height: 78 },
      { id: "dogpug", label: "Pug", width: 84, height: 88 },
      { id: "dogyorkie", label: "Yorkie", width: 78, height: 92 },
    ],
  },
  {
    title: "Pets",
    items: [
      { id: "zula", label: "Zula", width: 107, height: 158 },
      { id: "bodie", label: "Bodie", width: 109, height: 164 },
      { id: "marley", label: "Marley", width: 79, height: 116 },
      { id: "molly", label: "Molly", width: 86, height: 98 },
      { id: "zac", label: "Zac", width: 87, height: 100 },
      { id: "norman", label: "Norman", width: 140, height: 100 },
    ],
  },
  {
    title: "Plants and flowers",
    items: [
      { id: "plant", label: "Leafy plant", width: 78, height: 124 },
      { id: "snakeplant", label: "Snake plant", width: 93, height: 146 },
      { id: "pothos", label: "Trailing pothos", width: 141, height: 162 },
      { id: "fernpot", label: "Fern", width: 131, height: 122 },
      { id: "succulents", label: "Succulents", width: 112, height: 58 },
      { id: "pottedcactus", label: "Cactus", width: 69, height: 88 },
      { id: "bonsai", label: "Bonsai", width: 136, height: 104 },
      { id: "terrarium", label: "Terrarium", width: 82, height: 104 },
      { id: "herbs", label: "Kitchen herbs", width: 131, height: 70 },
      { id: "orchid", label: "Orchid", width: 96, height: 148 },
      { id: "roses", label: "Vase of roses", width: 95, height: 130 },
      { id: "sunflowerpot", label: "Sunflower", width: 75, height: 164 },
    ],
  },
  {
    title: "Reading nook",
    items: [
      { id: "candle", label: "Candles", width: 64, height: 90 },
      { id: "lamp", label: "Lamp", width: 116, height: 166 },
      { id: "lantern", label: "Lantern", width: 68, height: 106 },
      { id: "quill", label: "Quill and ink", width: 78, height: 82 },
      { id: "bookpile", label: "Pile of books", width: 154, height: 98 },
      { id: "teacup", label: "Teacup", width: 57, height: 60 },
      { id: "teapot", label: "Teapot", width: 112, height: 78 },
      { id: "clock", label: "Mantel clock", width: 152, height: 108 },
      { id: "typewriter", label: "Typewriter", width: 157, height: 118 },
      { id: "radio", label: "Radio", width: 143, height: 102 },
      { id: "pictureframe", label: "Framed picture", width: 107, height: 132 },
    ],
  },
  {
    title: "Curiosities",
    items: [
      { id: "shipinabottle", label: "Ship in a bottle", width: 172, height: 86 },
      { id: "globe", label: "Globe", width: 111, height: 148 },
      { id: "hourglass", label: "Hourglass", width: 56, height: 88 },
      { id: "telescope", label: "Telescope", width: 165, height: 156 },
      { id: "camera", label: "Camera", width: 88, height: 64 },
      { id: "snowglobe", label: "Snow globe", width: 66, height: 78 },
      { id: "crystalball", label: "Crystal ball", width: 73, height: 86 },
      { id: "chessknight", label: "Chess knight", width: 45, height: 70 },
      { id: "owlstatue", label: "Owl statue", width: 67, height: 100 },
      { id: "trophy", label: "Trophy", width: 93, height: 118 },
      { id: "pirateship", label: "Pirate ship", width: 134, height: 138 },
      { id: "pumpkin", label: "Pumpkin", width: 89, height: 84 },
    ],
  },
] as const;

export type ShelfItemId = (typeof SHELF_ITEM_KINDS)[number]["items"][number]["id"];
/** Something standing on the shelf: a chosen item, or the window. */
export type ShelfSpot = ShelfItemId | "window";
export type ShelfItem = { id: ShelfItemId; label: string; width: number; height: number };

export const SHELF_ITEMS: readonly ShelfItem[] = SHELF_ITEM_KINDS.flatMap((kind) => [
  ...kind.items,
]);
export const SHELF_ITEM_IDS = SHELF_ITEMS.map((item) => item.id);
const BY_ID = new Map<string, ShelfItem>(SHELF_ITEMS.map((item) => [item.id, item]));
const KIND = new Map<string, string>();
for (const kind of SHELF_ITEM_KINDS) for (const item of kind.items) KIND.set(item.id, kind.title);

export const shelfItem = (id: ShelfItemId): ShelfItem => BY_ID.get(id)!;
export const isShelfItem = (id: unknown): id is ShelfItemId => BY_ID.has(id as string);

/** Always on the shelf, after the 2nd book so a tablet shows it without scrolling. */
export const WINDOW_SIZE = { width: 130, height: 163 };
const WINDOW_AFTER = 1;
const FIRST_ITEM_AFTER = 3;

/** These have a second drawing, <id>lit.svg, for the evening and night. */
export const LIGHTS: readonly ShelfItemId[] = ["candle", "lamp", "lantern"];

export const DECOR_AMOUNTS = ["few", "some", "lots"] as const;
export type DecorAmount = (typeof DECOR_AMOUNTS)[number];
/** Books between one item and the next, taken in turn so the spacing isn't stiff. */
const GAPS: Record<DecorAmount, readonly number[]> = {
  few: [10, 9, 11],
  some: [6, 5, 7],
  lots: [3, 2, 4],
};
export const decorAmount = (value: unknown): DecorAmount =>
  DECOR_AMOUNTS.find((a) => a === value) ?? "some";

/**
 * The reader's items. Someone who has never chosen any (null) keeps what their
 * older "Decorations" setting showed; an empty list
 * means just books and the window.
 */
export function chosenItems(prefs: Pick<ShelfPrefs, "decor" | "decor_items">): ShelfItemId[] {
  if (prefs.decor_items) return [...new Set(prefs.decor_items.filter(isShelfItem))];
  if (prefs.decor === "minimal") return [];
  return prefs.decor === "plant" ? ["plant"] : ["cat", "plant"];
}

// Small repeatable shuffle: the same choice always gives the same shelf.
function shuffled<T>(list: readonly T[], seed: number): T[] {
  const out = [...list];
  let s = seed * 7919 + 17;
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 48271) % 2147483647;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** One of each kind in turn, so six cats and a lamp don't start with six cats. */
function mixed(items: readonly ShelfItemId[]): ShelfItemId[] {
  const kinds = new Map<string | undefined, ShelfItemId[]>();
  for (const id of items) kinds.set(KIND.get(id), [...(kinds.get(KIND.get(id)) ?? []), id]);
  const groups = [...kinds.values()];
  const longest = Math.max(...groups.map((g) => g.length));
  return Array.from({ length: longest }, (_, i) => groups.flatMap((g) => g.slice(i, i + 1))).flat();
}

/**
 * What stands after which book (by position): the window after the 2nd book, an
 * item after the 4th (or the last), then one every few books to the end. Every chosen item
 * appears once before any comes back, each round in a new order, never the same
 * item twice running and, where the choice allows, never two of a kind. Adding
 * books at the end leaves the earlier items where they were.
 */
export function placeItems(
  items: readonly ShelfItemId[],
  amount: DecorAmount,
  books: number,
): Map<number, ShelfSpot> {
  const places = new Map<number, ShelfSpot>();
  if (!books) return places;
  const window = Math.min(WINDOW_AFTER, books - 1);
  places.set(window, "window");
  if (!items.length) return places;
  const gaps = GAPS[amount];
  let round: ShelfItemId[] = [];
  let rounds = 0;
  let last: ShelfItemId | null = null;
  // Two books still make room for one item, before the window.
  const first = books > 2 ? Math.min(FIRST_ITEM_AFTER, books - 1) : books - 2;
  for (let after = first, n = 0; after >= 0 && after < books;) {
    // The first round follows the reader's own order.
    if (!round.length) round = mixed(rounds++ ? shuffled(items, rounds) : items);
    const kind: string | undefined = last ? KIND.get(last) : undefined;
    let pick = round.findIndex((id) => KIND.get(id) !== kind);
    if (pick < 0)
      pick = Math.max(
        0,
        round.findIndex((id) => id !== last),
      );
    last = round.splice(pick, 1)[0];
    places.set(after, last);
    after += gaps[n++ % 3];
  }
  return places;
}
