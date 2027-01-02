// What can stand between the books on the shelf, and where it goes. Drawings are
// in public/shelf/<id>.svg, except the orange cat, leafy plant and window, which
// ShelfDecor.tsx draws because they change with the season. The database checks
// only the format of a name, so adding an item is its SVG plus a line here.
import type { ShelfPrefs } from "./shelf";

/** Sizes are px on the laptop shelf, where books stand 140 to 181 tall. */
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
      { id: "snakeplant", label: "Snake plant", width: 90, height: 142 },
      { id: "pothos", label: "Trailing pothos", width: 131, height: 150 },
      { id: "fernpot", label: "Fern", width: 137, height: 128 },
      { id: "succulents", label: "Succulents", width: 143, height: 74 },
      { id: "pottedcactus", label: "Cactus", width: 82, height: 104 },
      { id: "bonsai", label: "Bonsai", width: 146, height: 112 },
      { id: "terrarium", label: "Terrarium", width: 96, height: 122 },
      { id: "herbs", label: "Kitchen herbs", width: 168, height: 90 },
      { id: "orchid", label: "Orchid", width: 104, height: 160 },
      { id: "roses", label: "Vase of roses", width: 104, height: 142 },
      { id: "sunflowerpot", label: "Sunflower", width: 74, height: 162 },
    ],
  },
  {
    title: "Reading nook",
    items: [
      { id: "window", label: "Window", width: 118, height: 148 },
      { id: "candle", label: "Candles", width: 83, height: 116 },
      { id: "lamp", label: "Lamp", width: 109, height: 156 },
      { id: "lantern", label: "Lantern", width: 72, height: 112 },
      { id: "quill", label: "Quill and ink", width: 99, height: 104 },
      { id: "bookpile", label: "Pile of books", width: 141, height: 90 },
      { id: "teacup", label: "Teacup", width: 88, height: 92 },
      { id: "teapot", label: "Teapot", width: 135, height: 94 },
      { id: "clock", label: "Mantel clock", width: 144, height: 102 },
      { id: "typewriter", label: "Typewriter", width: 149, height: 112 },
      { id: "radio", label: "Radio", width: 135, height: 96 },
      { id: "pictureframe", label: "Framed picture", width: 96, height: 118 },
    ],
  },
  {
    title: "Curiosities",
    items: [
      { id: "shipinabottle", label: "Ship in a bottle", width: 164, height: 82 },
      { id: "globe", label: "Globe", width: 105, height: 140 },
      { id: "hourglass", label: "Hourglass", width: 71, height: 112 },
      { id: "telescope", label: "Telescope", width: 150, height: 142 },
      { id: "camera", label: "Camera", width: 115, height: 84 },
      { id: "snowglobe", label: "Snow globe", width: 92, height: 108 },
      { id: "crystalball", label: "Crystal ball", width: 81, height: 96 },
      { id: "chessknight", label: "Chess knight", width: 76, height: 118 },
      { id: "owlstatue", label: "Owl statue", width: 85, height: 126 },
      { id: "trophy", label: "Trophy", width: 95, height: 120 },
      { id: "pirateship", label: "Pirate ship", width: 122, height: 126 },
      { id: "pumpkin", label: "Pumpkin", width: 91, height: 86 },
    ],
  },
] as const;

export type ShelfItemId = (typeof SHELF_ITEM_KINDS)[number]["items"][number]["id"];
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
 * older "Decorations" setting showed; an empty list means just books.
 */
export function chosenItems(prefs: Pick<ShelfPrefs, "decor" | "decor_items">): ShelfItemId[] {
  if (prefs.decor_items) return [...new Set(prefs.decor_items.filter(isShelfItem))];
  if (prefs.decor === "minimal") return [];
  return prefs.decor === "plant" ? ["plant", "window"] : ["cat", "window", "plant"];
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
 * Which item stands after which book (by position): the first after the 2nd
 * book, then one every few books to the end. Every chosen item appears once
 * before any comes back, each round in a new order, never the same item twice
 * running and, where the choice allows, never two of a kind. Adding books at the
 * end leaves the earlier items where they were.
 */
export function placeItems(
  items: readonly ShelfItemId[],
  amount: DecorAmount,
  books: number,
): Map<number, ShelfItemId> {
  const places = new Map<number, ShelfItemId>();
  if (!items.length || !books) return places;
  const gaps = GAPS[amount];
  let round: ShelfItemId[] = [];
  let rounds = 0;
  let last: ShelfItemId | null = null;
  for (let after = Math.min(1, books - 1), n = 0; after < books; after += gaps[n++ % 3]) {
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
  }
  return places;
}
