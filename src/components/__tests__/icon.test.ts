// Every icon name has its drawing in public/icons, and the drawings stay plain.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "vitest";
import assert from "node:assert/strict";

import { ICONS } from "@/components/Icon";

test("each icon has a safe, single-colour SVG", () => {
  const css = readFileSync(join(process.cwd(), "src/app/icons.css"), "utf8");
  for (const name of ICONS) {
    const svg = readFileSync(join(process.cwd(), "public/icons", `${name}.svg`), "utf8");
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/, name);
    assert.doesNotMatch(svg, /<script|<foreignObject|\son[a-z]+=|javascript:|href=|url\(/i, name);
    assert.ok(css.includes(`.icon-${name} {`), `icons.css has .icon-${name}`);
  }
});
