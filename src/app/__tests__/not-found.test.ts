// The 404 page: the sleeping cat, a plain apology and a way back, with no shelf.
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test, vi } from "vitest";
import assert from "node:assert/strict";

vi.mock("next/link", () => ({
  default: ({
    href,
    className,
    children,
  }: {
    href: string;
    className?: string;
    children: ReactNode;
  }) => createElement("a", { href, className }, children),
}));

const { default: NotFound, metadata } = await import("@/app/not-found");

test("the 404 page apologises, links home and hides its pictures from screen readers", () => {
  const html = renderToStaticMarkup(createElement(NotFound));
  assert.match(html, /<main class="not-found-page">/);
  assert.match(html, /<h1 class="not-found-title">Sorry, nothing here!<\/h1>/);
  assert.match(html, /<a href="\/today" class="btn-paint">Back to Today<\/a>/);
  assert.match(html, /<a href="\/books" class="btn-link">See every book<\/a>/);
  // The cat and plant are drawn inside a decorative panel.
  assert.match(html, /class="not-found-shelf paint-wall" aria-hidden="true"[\s\S]*<svg/);
  // It renders outside the app layout: no shelf header, no phone nav.
  assert.doesNotMatch(html, /shelf-header|phone-nav/);
  assert.equal(metadata.title, "Nothing here");
});
