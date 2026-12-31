import { describe, expect, test } from "vitest";

import {
  catalogIds,
  hasEditionIds,
  identityChanged,
  overridesFor,
  personalChanges,
  privateEditionMeta,
  providerIds,
  providerMeta,
} from "@/lib/book-write";
import type { CatalogBook } from "@/lib/catalog";

const catalog = { title: "Dune", author: "Frank Herbert", page_count: 604, series_name: null };

describe("catalog identifiers", () => {
  test("ISBNs are normalized and Google keys lose their prefix", () => {
    expect(catalogIds({ isbn: "0-441-17271-7", edition_key: "google:abc_1" })).toEqual({
      isbn: "0441172717",
      googlebooks: "abc_1",
    });
  });
  test("a work key is only passed with an edition-level identifier", () => {
    expect(catalogIds({ work_key: "/works/OL1W" })).toEqual({});
    expect(catalogIds({ edition_key: "/books/OL1M", work_key: "/works/OL1W" })).toEqual({
      openlibrary_edition: "/books/OL1M",
      openlibrary_work: "/works/OL1W",
    });
    expect(hasEditionIds(catalogIds({ work_key: "/works/OL1W" }))).toBe(false);
  });
  test("Hardcover and malformed keys never become stored identifiers", () => {
    expect(
      catalogIds({
        isbn: "9781324106296",
        edition_key: "hardcover:33634996",
        work_key: "hardcover:1",
      }),
    ).toEqual({ isbn: "9781324106296" });
    expect(catalogIds({ edition_key: "hardcover:33634996" })).toEqual({});
    expect(catalogIds({ edition_key: "/books/../x", work_key: "/works/OL1W" })).toEqual({});
  });
  test("only an edition-level identifier change switches editions", () => {
    const book = { isbn: "9780441172719", edition_key: "/books/OL1M", work_key: "/works/OL1W" };
    expect(identityChanged(book, { ...book, work_key: "/works/OL2W" })).toBe(false);
    expect(identityChanged(book, { ...book, isbn: "978-0-441-17271-9" })).toBe(false);
    expect(identityChanged(book, { ...book, isbn: "9780143039433" })).toBe(true);
    expect(identityChanged(book, { ...book, edition_key: null })).toBe(true);
  });
});

describe("overrides", () => {
  test("values equal to the catalog, or blank, inherit it", () => {
    const o = overridesFor({ title: "Dune", author: "", page_count: 604 }, catalog);
    expect(o.title_override).toBeNull();
    expect(o.author_override).toBeNull();
    expect(o.page_count_override).toBeNull();
  });
  test("a value that differs is kept for this reader only", () => {
    const o = overridesFor(
      { title: "Dune (Deluxe)", page_count: 896, series_name: "Dune" },
      catalog,
    );
    expect(o.title_override).toBe("Dune (Deluxe)");
    expect(o.page_count_override).toBe(896);
    expect(o.series_name_override).toBe("Dune");
  });
  test("every catalog field gets an override column, so stale overrides are cleared", () => {
    const o = overridesFor({}, catalog);
    expect(Object.keys(o)).toContain("cover_url_override");
    expect(Object.values(o).every((v) => v === null)).toBe(true);
  });
  test("personal changes never include catalog fields", () => {
    expect(personalChanges({ status: "finished", title: "x", rating: 4, isbn: "1" })).toEqual({
      status: "finished",
      rating: 4,
    });
  });
  test("a private edition gets only the non-blank catalog text", () => {
    expect(
      privateEditionMeta({ title: "Zine", author: "", status: "tbr", page_count: 20 }),
    ).toEqual({
      title: "Zine",
      page_count: 20,
    });
  });
});

describe("provider results", () => {
  const edition = {
    kind: "edition",
    source: "openlibrary",
    key: "/books/OL1M",
    edition_key: "/books/OL1M",
    work_key: "/works/OL1W",
    title: "Untitled",
    author: "Unknown author",
    isbn: "9780441172719",
    published_year: 1990,
    original_published_year: null,
    edition_year: 1990,
    binding: "",
    cover_url: "",
    page_count: 604,
    description: "",
    genres: [],
    edition_count: 1,
  } satisfies CatalogBook;
  test("placeholders and blanks never reach the catalog", () => {
    expect(providerMeta(edition)).toEqual({
      published_year: 1990,
      edition_year: 1990,
      page_count: 604,
    });
  });
  test("an edition result is resolved by its identifiers", () => {
    expect(providerIds(edition)).toEqual({
      isbn: "9780441172719",
      openlibrary_edition: "/books/OL1M",
      openlibrary_work: "/works/OL1W",
    });
  });
  test("a Hardcover printing's series is provider data for the shared work", () => {
    expect(
      providerMeta({ ...edition, source: "hardcover", series_name: "Dune", series_number: 1 }),
    ).toMatchObject({ series_name: "Dune", series_number: 1 });
  });
  test("a Hardcover edition is resolved by its ISBN alone", () => {
    expect(
      providerIds({
        ...edition,
        source: "hardcover",
        key: "hardcover:33634996",
        edition_key: "hardcover:33634996",
        work_key: "",
        isbn: "9781324106296",
      }),
    ).toEqual({ isbn: "9781324106296" });
    expect(
      providerIds({
        ...edition,
        source: "hardcover",
        kind: "work",
        key: "hardcover:1",
        isbn: "",
        edition_key: "",
        work_key: "hardcover:1",
      }),
    ).toEqual({});
  });
  test("a work result keeps only its work key", () => {
    expect(
      providerIds({
        ...edition,
        kind: "work",
        key: "/works/OL1W",
        edition_key: undefined,
        isbn: "",
      }),
    ).toEqual({
      openlibrary_work: "/works/OL1W",
    });
  });
});
