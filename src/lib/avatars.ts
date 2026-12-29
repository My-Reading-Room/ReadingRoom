// The animals a reader can pick (profiles.avatar). This list is the only place
// they are named: the database checks just the format (^[a-z]{1,20}$), so adding
// one is its SVG in public/avatars/ plus a line here, no migration.
export const AVATARS = [
  "cat",
  "fox",
  "owl",
  "bear",
  "rabbit",
  "frog",
  "hedgehog",
  "mouse",
  "badger",
  "penguin",
  "deer",
  "whale",
  "zula",
  "bodie",
  "shark",
  "dinosaur",
  "raccoon",
  "giraffe",
  "elephant",
  "rhino",
  "bull",
  "panda",
  "eagle",
] as const;
export type AvatarId = (typeof AVATARS)[number];

/** True for one of the sixteen animals; anything else (null, old values) shows initials. */
export const isAvatar = (value: unknown): value is AvatarId => AVATARS.includes(value as AvatarId);

/** "hedgehog" → "Hedgehog", for the picker's labels. */
export const avatarName = (id: AvatarId) => id.charAt(0).toUpperCase() + id.slice(1);
