type Props = { name: string; avatar?: string | null; size?: number };

/**
 * A reader's picture beside their name: initials for now; redesign step 6 adds
 * the chosen animal (`avatar`). Silent to screen readers because the name is
 * always written next to it or in the surrounding label.
 */
export function Avatar({ name, size = 44 }: Props) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    // Blank while the name is still loading (the shelf's Suspense fallback).
    .toUpperCase();
  return (
    <span
      className="avatar-initials"
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}
    >
      {initials}
    </span>
  );
}
