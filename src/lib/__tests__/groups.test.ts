import { describe, expect, test } from "vitest";

import { GROUP_NAME_MAX, GROUP_POST_MAX, parseGroupName, parseGroupPost } from "@/lib/groups";

describe("group input", () => {
  test("names are trimmed and limited", () => {
    expect(parseGroupName("  Family ")).toEqual({ name: "Family" });
    expect(parseGroupName(" ")).toHaveProperty("error");
    expect(parseGroupName(null)).toHaveProperty("error");
    expect(parseGroupName("x".repeat(GROUP_NAME_MAX + 1))).toHaveProperty("error");
  });
  test("posts are trimmed and limited", () => {
    expect(parseGroupPost(" Hi all \n")).toEqual({ body: "Hi all" });
    expect(parseGroupPost("")).toHaveProperty("error");
    expect(parseGroupPost("x".repeat(GROUP_POST_MAX + 1))).toHaveProperty("error");
  });
});
