import { describe, expect, test } from "vitest";

import { filterLibraryBooks } from "@/lib/library-view";
import type { BookInput } from "@/lib/types";

const books: BookInput[] = [
  {
    id: "old",
    title: "Old",
    status: "reading",
    created_at: "2026-10-01T10:00:00Z",
    shelf_order: 3,
  },
  {
    id: "new",
    title: "New",
    status: "reading",
    created_at: "2026-12-01T10:00:00Z",
    shelf_order: 1,
  },
  { id: "mid", title: "Middle", status: "tbr", created_at: "2026-11-10T10:00:00Z", shelf_order: 2 },
];

describe("My Library default recency", () => {
  test("latest book additions appear first, including within filtered shelves", () => {
    expect(filterLibraryBooks(books).map((b) => b.id)).toEqual(["new", "mid", "old"]);
    expect(filterLibraryBooks(books, { shelf: "reading" }).map((b) => b.id)).toEqual([
      "new",
      "old",
    ]);
  });
  test("preserves the ability to sort shelves by their explicit order", () => {
    expect(
      filterLibraryBooks(books, { sort: "shelf_order", sortDirection: "asc" }).map((b) => b.id),
    ).toEqual(["new", "mid", "old"]);
  });
  test("handles missing timestamps and stable ties", () => {
    const missing: BookInput = { id: "missing", title: "Z", status: "tbr" };
    expect(filterLibraryBooks([missing, ...books]).at(-1)?.id).toBe("missing");
    const tied = filterLibraryBooks([
      { id: "b", title: "Same", created_at: "2026-12-01T10:00:00Z" },
      { id: "a", title: "Same", created_at: "2026-12-01T10:00:00Z" },
    ]);
    expect(tied.map((b) => b.id)).toEqual(["a", "b"]);
  });
});
