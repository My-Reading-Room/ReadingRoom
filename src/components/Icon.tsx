export const ICONS = [
  "heart",
  "star",
  "comment",
  "scan",
  "import",
  "export",
  "finished",
  "replay",
  "trophy",
  "remove",
  "info",
] as const;

export type IconName = (typeof ICONS)[number];

/**
 * One of the hand-drawn icons in public/icons, in the colour of the text around
 * it. Always decorative: pair it with words, or give its button an aria-label.
 */
export function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <span className={`icon icon-${name}${className ? ` ${className}` : ""}`} aria-hidden="true" />
  );
}
