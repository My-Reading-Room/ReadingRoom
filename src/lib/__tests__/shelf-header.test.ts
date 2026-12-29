import { test } from "vitest";
import assert from "node:assert/strict";

import {
  filterShelf,
  headerShelfOrder,
  headerSpineSize,
  shelfFilterCount,
  showsCover,
  SPINE_PALETTE,
  spineColors,
  spineLabel,
  spineMotif,
  spineTitle,
  type HeaderBook,
} from "@/lib/shelf-header";
import { shelfDisplayOrder } from "@/lib/shelf";

const book = (over: Partial<HeaderBook>): HeaderBook => ({
  id: over.title ?? "x",
  title: "Untitled",
  author: "",
  genres: [],
  status: "tbr",
  favorite: false,
  shelf_order: 0,
  page_count: null,
  current_page: 0,
  cover_url: null,
  ...over,
});

const books = [
  book({ title: "Dracula", author: "Bram Stoker", favorite: true, shelf_order: 1 }),
  book({ title: "Dune", author: "Frank Herbert", status: "reading", shelf_order: 3 }),
  book({ title: "Emma", status: "finished", shelf_order: 2 }),
  book({ title: "Ulysses", status: "reading", favorite: true, shelf_order: 4 }),
];

test("header puts books being read first, then saved order", () => {
  assert.deepEqual(
    headerShelfOrder(books).map((b) => b.title),
    ["Dune", "Ulysses", "Dracula", "Emma"],
  );
});

test("header order leaves the Bookshelf page order (favorites first) unchanged", () => {
  assert.deepEqual(
    shelfDisplayOrder(books).map((b) => b.title),
    ["Dracula", "Ulysses", "Dune", "Emma"],
  );
});

test("spine label is a full sentence with author and status", () => {
  assert.equal(spineLabel(books[0]), "Dracula by Bram Stoker, want to read");
  assert.equal(spineLabel(books[2]), "Emma, finished");
  assert.equal(spineLabel(book({ title: "X", status: "dnf" })), "X, set aside");
});

test("spine title drops series and subtitle", () => {
  assert.equal(
    spineTitle("The Name of the Wind (The Kingkiller Chronicle, #1)"),
    "The Name of the Wind",
  );
  assert.equal(spineTitle("Sapiens: A Brief History of Humankind"), "Sapiens");
  assert.equal(spineTitle("(Untitled)"), "(Untitled)");
});

function contrast(a: string, b: string) {
  const lum = (h: string) => {
    const c = (i: number) => {
      const v = parseInt(h.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * c(1) + 0.7152 * c(3) + 0.0722 * c(5);
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test("every spine paint keeps its title readable (4.5:1)", () => {
  for (const [bg, ink] of SPINE_PALETTE) {
    assert.ok(contrast(bg, ink) >= 4.5, `${ink} on ${bg}: ${contrast(bg, ink).toFixed(2)}`);
  }
});

test("spine colour is stable per title", () => {
  assert.deepEqual(spineColors("Dune"), spineColors("Dune"));
});

test("spine symbol follows the first genre, with a default", () => {
  assert.equal(spineMotif(["Science Fiction", "Classic"]), "star");
  assert.equal(spineMotif(["Gothic"]), "moon");
  assert.equal(spineMotif(["Fantasy"]), "diamond");
  assert.equal(spineMotif(["Memoir"]), "sun");
  assert.equal(spineMotif([]), "leaf");
  assert.equal(spineMotif(null), "leaf");
  assert.equal(spineMotif(["Poetry"]), "leaf");
});

test("spine size grows with page count and stays in range", () => {
  const thin = headerSpineSize(book({ page_count: 80 }));
  const thick = headerSpineSize(book({ page_count: 1400 }));
  assert.ok(thin.width >= 40 && thick.width <= 76 && thick.width > thin.width);
  assert.ok(thin.height >= 140 && thick.height <= 181);
  assert.ok(
    headerSpineSize(book({ page_count: 400 }), true).width <
      headerSpineSize(book({ page_count: 400 })).width,
  );
});

test("mixed shelves show covers only for books being read", () => {
  assert.equal(showsCover("mix", { status: "reading" }), true);
  assert.equal(showsCover("mix", { status: "tbr" }), false);
  assert.equal(showsCover("covers", { status: "tbr" }), true);
  assert.equal(showsCover("spines", { status: "reading" }), false);
});

test("filters and search narrow the shelf", () => {
  assert.deepEqual(
    filterShelf(books, "favorites").map((b) => b.title),
    ["Dracula", "Ulysses"],
  );
  assert.deepEqual(
    filterShelf(books, "all", "herbert").map((b) => b.title),
    ["Dune"],
  );
  assert.equal(shelfFilterCount(books, "reading"), 2);
});
