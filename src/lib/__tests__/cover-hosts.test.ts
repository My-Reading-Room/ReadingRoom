import { expect, test } from "vitest";

import { allowedCoverUrl } from "@/lib/cover-hosts";

test("only https covers on allowed hosts are rendered", () => {
  expect(allowedCoverUrl("https://covers.openlibrary.org/b/id/1-M.jpg")).toBe(
    "https://covers.openlibrary.org/b/id/1-M.jpg",
  );
  expect(allowedCoverUrl("https://books.google.com/books/content?id=x")).toMatch(
    /^https:\/\/books\.google\.com/,
  );
  expect(allowedCoverUrl("http://books.google.com/books/content?id=x&printsec=frontcover")).toBe(
    "https://books.google.com/books/content?id=x&printsec=frontcover",
  );
  for (const bad of [
    "http://tracker.example/pixel.gif",
    "ftp://books.google.com/books/content?id=x",
    "https://user:secret@books.google.com/books/content?id=x",
    "https://books.google.com:8443/books/content?id=x",
    "https://tracker.example/pixel.gif", // arbitrary host could log viewers' IPs (#9)
    "https://covers.openlibrary.org.evil.example/x.jpg",
    "https://archive.org/download/x.jpg", // redirect target only; never requested directly
    "blob:https://books.google.com/a-cover",
    "javascript:alert(1)",
    "data:image/svg+xml,<svg/>",
    "not a url",
    "",
    null,
  ]) {
    expect(allowedCoverUrl(bad), String(bad)).toBeNull();
  }
});
