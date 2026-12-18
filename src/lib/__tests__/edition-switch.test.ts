import { describe, expect, test } from "vitest";

import { pageAfterSwitch, sameWork, suggestedPage } from "@/lib/edition-switch";

describe("sameWork", () => {
  const book = { title: "Dune (Dune #1)", author: "Frank Herbert", work_key: null };
  test("uses the work key when both have one", () => {
    expect(
      sameWork(
        { ...book, work_key: "/works/OL1W" },
        { title: "x", author: "y", work_key: "/works/OL1W" },
      ),
    ).toBe(true);
    expect(
      sameWork(
        { ...book, work_key: "/works/OL1W" },
        { title: "Dune", author: "Frank Herbert", work_key: "/works/OL2W" },
      ),
    ).toBe(false);
  });
  test("otherwise needs the same title (ignoring the series suffix) and author", () => {
    expect(
      sameWork(book, { title: "DUNE", author: "frank herbert", work_key: "/works/OL1W" }),
    ).toBe(true);
    expect(sameWork(book, { title: "Dune Messiah", author: "Frank Herbert" })).toBe(false);
    expect(sameWork(book, { title: "Dune", author: "Brian Herbert" })).toBe(false);
    expect(sameWork({ ...book, author: "" }, { title: "Dune", author: "" })).toBe(false);
  });
});

describe("moving the current page to a new edition", () => {
  test("suggests the same place in the book", () => {
    expect(suggestedPage(302, 604, 397)).toBe(199);
    expect(suggestedPage(604, 604, 397)).toBe(397);
    expect(suggestedPage(0, 604, 397)).toBe(0);
    expect(suggestedPage(100, null, 397)).toBeNull();
  });
  test("keeps a page that fits, and refuses one that doesn't", () => {
    const reading = { status: "reading", current_page: 302 };
    expect(pageAfterSwitch(reading, "199", 397)).toEqual({ page: 199 });
    expect(pageAfterSwitch(reading, "", 604)).toEqual({ page: 302 });
    expect(pageAfterSwitch(reading, "", 250)).toHaveProperty("error");
    expect(pageAfterSwitch(reading, "-3", 397)).toHaveProperty("error");
    expect(pageAfterSwitch(reading, "12", null)).toEqual({ page: 12 });
  });
  test("a finished book ends on the new edition's last page", () => {
    expect(pageAfterSwitch({ status: "finished", current_page: 604 }, "", 397)).toEqual({
      page: 397,
    });
  });
});
