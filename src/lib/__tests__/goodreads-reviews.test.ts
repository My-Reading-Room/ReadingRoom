import { describe, expect, test } from "vitest";

import { goodreadsReview, parseGoodreads, prepareGoodreadsImport } from "@/lib/goodreads-import";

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
