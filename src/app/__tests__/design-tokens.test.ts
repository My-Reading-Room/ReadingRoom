// Guards the readable-colour pairs from the redesign guide: editing a token in
// design-tokens.css must keep every text/background pairing at WCAG AA (4.5:1).
import { readFileSync } from "node:fs";
import { test } from "vitest";
import assert from "node:assert/strict";

const css = readFileSync(new URL("../design-tokens.css", import.meta.url), "utf8");
const token = (name: string): string => {
  const match = css.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, "i"));
  if (!match) throw new Error(`--${name} is missing or not a 6-digit hex`);
  return match[1];
};

function luminance(hex: string): number {
  const channel = (i: number) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// [text token, background token]
const PAIRS: [string, string][] = [
  ["color-text", "color-background"],
  ["color-muted", "color-background"],
  ["color-link", "color-background"],
  ["color-primary-dark", "color-background"],
  ["color-cream", "color-primary"],
  ["color-cream", "color-primary-dark"],
  ["color-cream", "color-danger"],
  ["color-ink-on-gold", "color-accent"],
  // Supporting surfaces used by the remapped legacy screens.
  ["color-text", "color-surface"],
  ["color-muted", "color-surface"],
  ["color-muted", "color-surface-sunk"],
  ["color-primary-dark", "color-surface-sunk"],
  ["color-link", "color-primary-light"],
  ["color-danger", "color-danger-light"],
  ["color-line", "color-background"],
  ["color-teal", "color-teal-light"],
];

for (const [fg, bg] of PAIRS) {
  test(`--${fg} on --${bg} reaches 4.5:1`, () => {
    const ratio = contrast(token(fg), token(bg));
    assert.ok(ratio >= 4.5, `${ratio.toFixed(2)}:1`);
  });
}

test("gold stays a fill, never text on paper", () => {
  // Documented in the guide (1.8:1); this fails if gold ever becomes text-safe,
  // which would mean the palette changed and the guide needs updating too.
  assert.ok(contrast(token("color-accent"), token("color-background")) < 3);
});
