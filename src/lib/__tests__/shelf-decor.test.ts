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
} from "@/lib/shelf-decor";

const PAINTED = ["cat", "plant", "window"];
const gaps = (places: Map<number, ShelfItemId>) => {
  const at = [...places.keys()];
  return at.slice(1).map((n, i) => n - at[i]);
};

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
  assert.deepEqual(old("cozy"), ["cat", "window", "plant"]);
  assert.deepEqual(old("plant"), ["plant", "window"]);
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
  const order = [...placeItems(items, "lots", 400).values()];
  for (let i = 0; i + items.length <= order.length; i += items.length)
    assert.equal(new Set(order.slice(i, i + items.length)).size, items.length);
  assert.ok(order.every((id, i) => id !== order[i - 1]));
  const two = [...placeItems(["cat", "catblack"], "lots", 200).values()];
  assert.ok(
    two.every((id, i) => id !== two[i - 1]),
    "two of a kind still take turns",
  );
});

test("kinds are mixed from the start", () => {
  const start = [...placeItems([...SHELF_ITEM_IDS], "lots", 25).values()].slice(0, 7);
  const kindOf = (id: ShelfItemId) =>
    SHELF_ITEM_KINDS.find((k) => k.items.some((item) => item.id === id))?.title;
  assert.equal(new Set(start.map(kindOf)).size, 7);
});

test("a longer library leaves the earlier items where they were", () => {
  const items: ShelfItemId[] = ["cat", "plant", "candle", "globe"];
  const short = [...placeItems(items, "some", 60)];
  assert.deepEqual([...placeItems(items, "some", 200)].slice(0, short.length), short);
});

test("short and empty shelves", () => {
  assert.equal(placeItems(["cat"], "some", 0).size, 0);
  assert.equal(placeItems([], "lots", 50).size, 0);
  assert.deepEqual([...placeItems(["cat"], "some", 1)], [[0, "cat"]]);
  assert.equal(new Set(placeItems(["cat"], "lots", 30).values()).size, 1);
});
