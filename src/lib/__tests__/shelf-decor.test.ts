// Shelf items: each one has its drawing, old choices still read, and the items are
// spread to the end of a long shelf without bunching up.
import { readdirSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "vitest";

import {
  chosenItems,
  DECOR_AMOUNTS,
  LIGHTS,
  placeItems,
  SHELF_ITEM_IDS,
  SHELF_ITEM_KINDS,
  SHELF_ITEMS,
  type ShelfItemId,
  type ShelfSpot,
} from "@/lib/shelf-decor";

const PAINTED = ["cat", "plant"];
const gaps = (places: Map<number, ShelfSpot>) => {
  const at = [...places].filter(([, id]) => id !== "window").map(([n]) => n);
  return at.slice(1).map((n, i) => n - at[i]);
};
/** The chosen items in shelf order, without the window. */
const itemsOn = (...args: Parameters<typeof placeItems>) =>
  [...placeItems(...args)].filter((p): p is [number, ShelfItemId] => p[1] !== "window");

test("every item has its drawing, and every drawing is used", () => {
  const drawn = readdirSync(new URL("../../../public/shelf/", import.meta.url)).sort();
  const wanted = [
    ...SHELF_ITEM_IDS.filter((id) => !PAINTED.includes(id)).map((id) => `${id}.svg`),
    ...LIGHTS.map((id) => `${id}lit.svg`),
  ].sort();
  assert.deepEqual(drawn, wanted);
  assert.equal(new Set(SHELF_ITEM_IDS).size, SHELF_ITEM_IDS.length, "no duplicates");
  for (const item of SHELF_ITEMS) {
    assert.match(item.id, /^[a-z]{1,20}$/);
    assert.ok(item.height <= 170, `${item.id} is taller than the shelf has room for`);
  }
  assert.ok(SHELF_ITEMS.length <= 100, "the database holds up to 100");
});

test("a shelf saved before items existed keeps what it showed", () => {
  const old = (decor: string) => chosenItems({ decor, decor_items: null });
  assert.deepEqual(old("cozy"), ["cat", "plant"]);
  assert.deepEqual(old("plant"), ["plant"]);
  assert.deepEqual(old("minimal"), []);
  assert.deepEqual(chosenItems({ decor: "cozy", decor_items: [] }), []);
  assert.deepEqual(chosenItems({ decor: "minimal", decor_items: ["quill", "gone", "quill"] }), [
    "quill",
  ]);
});

test("items run to the end of a long shelf, at the amount chosen", () => {
  const range = { few: [9, 11], some: [5, 7], lots: [2, 4] } as const;
  for (const amount of DECOR_AMOUNTS) {
    const places = placeItems(["cat", "candle", "globe"], amount, 300);
    const [min, max] = range[amount];
    assert.ok(
      gaps(places).every((g) => g >= min && g <= max),
      amount,
    );
    assert.ok(Math.max(...places.keys()) >= 300 - max - 1, `${amount} stops early`);
  }
});

test("everything chosen appears before anything repeats, never twice running", () => {
  const items: ShelfItemId[] = ["cat", "catblack", "dogpug", "plant", "roses", "candle", "globe"];
  const order = itemsOn(items, "lots", 400).map(([, id]) => id);
  for (let i = 0; i + items.length <= order.length; i += items.length)
    assert.equal(new Set(order.slice(i, i + items.length)).size, items.length);
  assert.ok(order.every((id, i) => id !== order[i - 1]));
  const two = itemsOn(["cat", "catblack"], "lots", 200).map(([, id]) => id);
  assert.ok(
    two.every((id, i) => id !== two[i - 1]),
    "two of a kind still take turns",
  );
});

test("kinds are mixed from the start", () => {
  const start = itemsOn([...SHELF_ITEM_IDS], "lots", 30)
    .map(([, id]) => id)
    .slice(0, 7);
  const kindOf = (id: ShelfItemId) =>
    SHELF_ITEM_KINDS.find((k) => k.items.some((item) => item.id === id))?.title;
  assert.equal(new Set(start.map(kindOf)).size, 7);
});

test("a longer library leaves the earlier items where they were", () => {
  const items: ShelfItemId[] = ["cat", "plant", "candle", "globe"];
  const short = [...placeItems(items, "some", 60)];
  assert.deepEqual([...placeItems(items, "some", 200)].slice(0, short.length), short);
});

test("the window has its spot on every shelf, whatever is chosen", () => {
  for (const items of [[], ["cat"], [...SHELF_ITEM_IDS]] as ShelfItemId[][])
    for (const books of [1, 2, 3, 4, 50, 300])
      for (const amount of DECOR_AMOUNTS) {
        const places = placeItems(items, amount, books);
        assert.equal(places.get(Math.min(1, books - 1)), "window");
        assert.equal([...places.values()].filter((id) => id === "window").length, 1);
      }
  assert.ok(!(SHELF_ITEM_IDS as string[]).includes("window"), "not something to take off");
});

test("short and empty shelves", () => {
  assert.equal(placeItems(["cat"], "some", 0).size, 0);
  assert.deepEqual(itemsOn([], "lots", 50), []);
  assert.deepEqual(itemsOn(["cat"], "some", 1), []);
  assert.deepEqual(itemsOn(["cat"], "some", 2), [[0, "cat"]]);
  assert.deepEqual(itemsOn(["cat"], "some", 3), [[2, "cat"]]);
  assert.equal(new Set(itemsOn(["cat"], "lots", 30).map(([, id]) => id)).size, 1);
});
