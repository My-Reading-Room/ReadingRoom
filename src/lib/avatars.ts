// The twelve animals a reader can pick (profiles.avatar). Must match the
// profiles_avatar_check constraint in 20261229152333_profile_avatars.sql.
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
] as const;
export type AvatarId = (typeof AVATARS)[number];

/** True for one of the twelve animals; anything else (null, old values) shows initials. */
export const isAvatar = (value: unknown): value is AvatarId => AVATARS.includes(value as AvatarId);

/** "hedgehog" → "Hedgehog", for the picker's labels. */
export const avatarName = (id: AvatarId) => id.charAt(0).toUpperCase() + id.slice(1);
