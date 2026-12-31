// A Hardcover series lined up against a reader's shelf, and the Goodreads-style title label.
import { afterEach, describe, expect, test, vi } from "vitest";

import { hardcoverSeries, resetHardcover, type SeriesView } from "@/lib/hardcover";
import { plainTitle, seriesLabel, seriesWithShelf, type ShelfBook } from "@/lib/series-shelf";

const view: SeriesView = {
  name: "Dune",
  total: 6,
  completed: true,
  entries: [
    { position: 0, title: "The Road to Dune", author: "Frank Herbert", year: 2005, main: false },
    { position: 1, title: "Dune", author: "Frank Herbert", year: 1965, main: true },
    { position: 1.5, title: "Dune: Tales", author: "Frank Herbert", year: null, main: false },
    { position: 2, title: "Dune Messiah", author: "Frank Herbert", year: 1969, main: true },
    { position: 3, title: "Children of Dune", author: "Frank Herbert", year: 1976, main: true },
  ],
};
const shelf: ShelfBook[] = [
  { id: "a", title: "Dune (Dune Chronicles, #1)", author: "Frank Herbert", status: "finished" },
  {
    id: "b",
    title: "Messiah",
    author: "F. Herbert",
    status: "reading",
    series_name: "Dune",
    series_number: 2,
  },
  { id: "c", title: "Dune: Tales", author: "Frank Herbert", status: "tbr" },
  { id: "d", title: "Children of Dune", author: "Someone Else", status: "tbr" },
];

describe("seriesWithShelf", () => {
  const rows = seriesWithShelf(view, shelf, "b");
  test("main books always show; extras only when owned", () => {
    expect(rows.map((r) => r.position)).toEqual([1, 1.5, 2, 3]);
  });
  test("matches by title (ignoring a Goodreads series suffix) or by series name and number", () => {
    expect(rows.find((r) => r.position === 1)?.owned).toEqual({ id: "a", status: "finished" });
    expect(rows.find((r) => r.position === 2)?.owned).toEqual({ id: "b", status: "reading" });
    expect(rows.find((r) => r.position === 1.5)?.owned?.id).toBe("c");
  });
  test("a same-titled book by a different author isn't counted", () => {
    expect(rows.find((r) => r.position === 3)?.owned).toBeNull();
  });
  test("the viewed book is marked", () => {
    expect(rows.filter((r) => r.current).map((r) => r.position)).toEqual([2]);
  });
});

test("titles read like Goodreads: 'Dune (Dune, #1)'", () => {
  expect(seriesLabel({ title: "Dune", series_name: "Dune", series_number: 1 })).toBe("Dune, #1");
  expect(
    seriesLabel({
      title: "Edgedancer",
      series_name: "The Stormlight Archive",
      series_number: "2.5",
    }),
  ).toBe("The Stormlight Archive, #2.5");
  expect(seriesLabel({ title: "The Name of the Wind (The Kingkiller Chronicle, #1)" })).toBe(
    "The Kingkiller Chronicle, #1",
  );
  expect(plainTitle("The Name of the Wind (The Kingkiller Chronicle, #1)")).toBe(
    "The Name of the Wind",
  );
  expect(seriesLabel({ title: "Atomic Habits" })).toBeNull();
});

describe("hardcoverSeries", () => {
  const auth = { token: "t", userAgent: "test" };
  afterEach(() => {
    vi.unstubAllGlobals();
    resetHardcover();
  });
  const entry = (position: number, title: string, details = String(position)) => ({
    position,
    details,
    book: {
      id: Math.round(position * 10) + 1,
      title,
      release_year: 1965,
      cached_contributors: [{ author: { name: "Frank Herbert" } }],
    },
  });

  test("finds the series by ISBN, keeps the most-read book per position, skips box sets and split parts", async () => {
    const queries: string[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      const { query } = JSON.parse(String(init.body));
      queries.push(query.includes("book_series") ? "series" : "isbn");
      const data = query.includes("book_series")
        ? {
            series_by_pk: { id: 1150, name: "Dune", primary_books_count: 6, is_completed: true },
            book_series: [
              entry(1, "Dune"),
              entry(1, "Duna"), // a less-read translation at the same position
              entry(1, "Dune Trilogy Box Set", "1-3"),
              entry(1.1, "Dune: Part 1 of 2"),
              entry(2, "Dune Messiah"),
              entry(7, "I cacciatori di Dune"),
            ],
          }
        : {
            editions: [
              {
                book: {
                  cached_featured_series: {
                    position: 1,
                    collection: false,
                    series: { id: 1150, name: "Dune", primary_books_count: 6 },
                  },
                },
              },
            ],
          };
      return { ok: true, status: 200, json: async () => ({ data }) };
    });
    const found = await hardcoverSeries(auth, { isbn: "9780441172719", name: "Dune" });
    expect(queries).toEqual(["isbn", "series"]);
    expect(found).toMatchObject({ name: "Dune", total: 6, completed: true });
    expect(found!.entries.map((e) => [e.position, e.title, e.main])).toEqual([
      [1, "Dune", true],
      [1.1, "Dune: Part 1 of 2", false],
      [2, "Dune Messiah", true],
      [7, "I cacciatori di Dune", false],
    ]);
  });

  test("a collection isn't a series, and a series search needs the same name", async () => {
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      const { query } = JSON.parse(String(init.body));
      const data = query.includes("editions")
        ? {
            editions: [
              {
                book: {
                  cached_featured_series: {
                    position: null,
                    collection: true,
                    series: { id: 9, name: "The Roald Dahl Classic Collection" },
                  },
                },
              },
            ],
          }
        : {
            search: {
              results: {
                hits: [
                  {
                    document: {
                      id: 5,
                      name: "Red Rising Saga (Dramatized Adaptation)",
                      author_name: "Pierce Brown",
                    },
                  },
                ],
              },
            },
          };
      return { ok: true, status: 200, json: async () => ({ data }) };
    });
    expect(
      await hardcoverSeries(auth, {
        isbn: "9780142410349",
        name: "Red Rising Saga",
        author: "Pierce Brown",
      }),
    ).toBeNull();
  });
});
