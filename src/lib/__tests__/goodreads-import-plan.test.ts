import { describe, expect, test } from "vitest";

import {
  goodreadsReview,
  goodreadsShelves,
  parseGoodreads,
  prepareGoodreadsImport,
} from "@/lib/goodreads-import";

const header =
  "Book Id,Title,Author,ISBN13,My Rating,Exclusive Shelf,Date Read,My Review,Spoiler,Private Notes";
const csv = [
  header,
  '1,Dune,Frank Herbert,="9780441013593",5,read,2024/03/01,"Spice.<br/>Worms.",true,',
  "2,Jurassic Park,Michael Crichton,,4,read,2024/04/01,,,My own note",
  "3,The Hobbit,J.R.R. Tolkien,,0,to-read,,,,",
].join("\n");

describe("Goodreads reviews", () => {
  test("My Review becomes a review, keeping line breaks and the spoiler flag", () => {
    expect(goodreadsReview("Spice.<br/>Worms.", "true")).toEqual({
      body: "Spice.\nWorms.",
      spoiler: true,
    });
    expect(goodreadsReview("  ", "true")).toBeNull();
    expect(goodreadsReview("Fine", "")).toEqual({ body: "Fine", spoiler: false });
  });

  test("the import keeps reviews and private notes apart", () => {
    const rows = parseGoodreads(csv, { userId: "u1", uuid: () => "id" });
    expect(rows.map((r) => [r.title, r.review, r.notes])).toEqual([
      ["Dune", { body: "Spice.\nWorms.", spoiler: true }, ""],
      ["Jurassic Park", null, "My own note"],
      ["The Hobbit", null, ""],
    ]);
  });

  test("each review is paired with its new or existing book, and never saved as a field", () => {
    const rows = parseGoodreads(csv, { userId: "u1", uuid: () => "id" });
    const dune = { id: "b-dune", title: "Dune", author: "Frank Herbert", notes: "Spice. Worms." };
    const plan = prepareGoodreadsImport(rows, [dune]);
    expect(plan.reviews).toHaveLength(1);
    expect(plan.reviews[0].existing).toBe(dune);
    expect(plan.additions.every((b) => !("review" in b))).toBe(true);

    const fresh = prepareGoodreadsImport(rows, []);
    expect(fresh.reviews[0].existing).toBeNull();
    expect(fresh.additions).toContain(fresh.reviews[0].book);
  });
});

describe("Goodreads book ids", () => {
  const rows = parseGoodreads(
    [
      "Book Id,Title,Author,ISBN13,Exclusive Shelf",
      "111,Renamed On Goodreads,Frank Herbert,,read",
      "222,Jurassic Park,Michael Crichton,,read",
      "333,The Hobbit,J.R.R. Tolkien,,to-read",
    ].join("\n"),
    { userId: "u1", uuid: () => "id" },
  );
  test("are read from Book Id", () => {
    expect(rows.map((r) => r.goodreads_book_id)).toEqual(["111", "222", "333"]);
  });
  test("match an existing book first, even under a different title", () => {
    const dune = { id: "b1", title: "Dune", author: "Frank Herbert", goodreads_book_id: "111" };
    const plan = prepareGoodreadsImport(rows, [dune]);
    expect(plan.additions.map((b) => b.title)).not.toContain("Renamed On Goodreads");
  });
  test("fill a blank id; an id another book holds matches that book instead", () => {
    const park = { id: "b2", title: "Jurassic Park", author: "Michael Crichton" };
    const hobbit = { id: "b3", title: "The Hobbit", author: "J.R.R. Tolkien" };
    const other = {
      id: "b4",
      title: "Something Else",
      author: "Someone",
      goodreads_book_id: "333",
    };
    const plan = prepareGoodreadsImport(rows, [park, hobbit, other]);
    const byId = (id: string) =>
      plan.all.find((b) => (b as { id?: string }).id === id) as
        { goodreads_book_id?: string | null } | undefined;
    expect(byId("b2")?.goodreads_book_id).toBe("222");
    // Row 333 is the book that already has Goodreads id 333, not the same-titled Hobbit.
    expect(byId("b4")?.goodreads_book_id).toBe("333");
    expect(byId("b3")).toBeUndefined();
    expect(plan.additions).toHaveLength(1);
  });
});

describe("Goodreads shelves", () => {
  test("custom shelves become My shelves names; built-in ones don't", () => {
    expect(goodreadsShelves("to-read, christmas-list, favorites, book_club_2026")).toEqual([
      "Christmas list",
      "Book club 2026",
    ]);
    expect(goodreadsShelves("read, currently-reading, dnf")).toEqual([]);
    expect(goodreadsShelves("")).toEqual([]);
    expect(goodreadsShelves("sci-fi, Sci-Fi, sci_fi")).toEqual(["Sci fi"]);
  });
});

describe("import preview entries", () => {
  const csvRows = parseGoodreads(
    [
      "Book Id,Title,Author,ISBN13,Number of Pages,Exclusive Shelf,Bookshelves",
      "1,Dune,Frank Herbert,,604,read,owned",
      "2,Jurassic Park,Michael Crichton,,400,read,",
      "3,The Hobbit,J.R.R. Tolkien,,310,to-read,",
      "4,The Hobbit,J.R.R. Tolkien,,310,to-read,",
    ].join("\n"),
    { userId: "u1", uuid: () => "id" },
  );
  const library = [
    { id: "b1", title: "Dune", author: "Frank Herbert", page_count: 604, goodreads_book_id: "1" },
    { id: "b2", title: "Jurassic Park", author: "Michael Crichton", page_count: null },
  ];
  test("say per row what importing would do", () => {
    const { entries } = prepareGoodreadsImport(csvRows, library);
    expect(entries.map((e) => [e.index, e.kind])).toEqual([
      [0, "update"],
      [1, "update"],
      [2, "new"],
      [3, "duplicate"],
    ]);
    // Dune only gains a shelf; Jurassic Park gains its page count and Goodreads id.
    expect(entries[0].fills).toEqual(["shelves: Owned"]);
    expect(entries[1].fills).toEqual(expect.arrayContaining(["page count", "Goodreads ID"]));
  });
  test("a book with nothing to fill is up to date", () => {
    const rows = csvRows.slice(0, 1).map((r) => ({ ...r, shelves: [] }));
    expect(prepareGoodreadsImport(rows, library).entries[0].kind).toBe("unchanged");
  });
});
