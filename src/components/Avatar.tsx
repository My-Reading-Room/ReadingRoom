import { initialsColor, isAvatar } from "@/lib/avatars";

type Props = { name: string; avatar?: string | null; size?: number };

/**
 * A reader's picture beside their name: their chosen animal, or their initials
 * in the colour they picked (gold if they have not picked anything;
 * nobody is given an animal they did not choose).
 * Silent to screen readers because the name is always written next to it or in
 * the surrounding label.
 */
export function Avatar({ name, avatar, size = 44 }: Props) {
  if (isAvatar(avatar)) {
    return (
      // Same-origin SVG at a fixed small size; next/image would add nothing here.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        className="avatar-animal"
        src={`/avatars/${avatar}.svg`}
        alt=""
        width={size}
        height={size}
        decoding="async"
      />
    );
  }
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
      className={`avatar-initials ${initialsColor(avatar)}`}
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}
    >
      {initials}
    </span>
  );
}
