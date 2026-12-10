import { describe, expect, test } from "vitest";

import { parseReview } from "@/lib/book-review";

describe("parseReview", () => {
  test("trims and defaults to private", () => {
    expect(parseReview({ body: "  Great. ", visibility: undefined, spoiler: undefined })).toEqual({
      review: { body: "Great.", visibility: "private", spoiler: false },
    });
  });
  test("reads the form's spoiler checkbox and friends visibility", () => {
    expect(parseReview({ body: "Twist!", visibility: "friends", spoiler: "on" })).toEqual({
      review: { body: "Twist!", visibility: "friends", spoiler: true },
    });
  });
  test("a blank review is an error, unless it's optional", () => {
    expect(parseReview({ body: " ", visibility: "private", spoiler: null })).toHaveProperty(
      "error",
    );
    expect(
      parseReview({ body: "", visibility: "private", spoiler: null }, { optional: true }),
    ).toEqual({
      review: null,
    });
  });
  test("rejects public visibility and overlong reviews", () => {
    expect(parseReview({ body: "Hi", visibility: "public", spoiler: null })).toHaveProperty(
      "error",
    );
    expect(
      parseReview({ body: "x".repeat(8001), visibility: "private", spoiler: null }),
    ).toHaveProperty("error");
  });
});
