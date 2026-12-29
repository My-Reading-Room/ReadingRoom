import { expect, test } from "vitest";

import { shelfBookSize } from "@/lib/shelf";

const book = (id: string, shelf_order: number, extra = {}) => ({
  id,
  title: id,
  status: "tbr",
  favorite: false,
  shelf_order,
  page_count: 300,
  ...extra,
});

test("visual size uses measurements, else page count, within bounds", () => {
  expect(shelfBookSize(book("a", 1, { page_count: 0 }))).toEqual({ thickness: 9, height: 104 });
  expect(shelfBookSize(book("a", 1, { page_count: 3000 }))).toEqual({ thickness: 33, height: 148 });
  expect(shelfBookSize(book("a", 1, { thickness_mm: 30, height_mm: 200 }))).toEqual({
    thickness: 19,
    height: 124,
  });
});
