// The pictures a reader can pick (profiles.avatar), animals and named pets.
// These lists are the only place they are named: the database checks just the
// format (^[a-z]{1,20}$), so adding one is its SVG in public/avatars/ plus a
// line here, no migration.
export const ANIMALS = [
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
  "shark",
  "dinosaur",
  "raccoon",
  "giraffe",
  "elephant",
  "rhino",
  "bull",
  "panda",
  "eagle",
  "cow",
  "pig",
  "horse",
  "monkey",
  "gorilla",
  "lion",
  "tiger",
  "wolf",
  "koala",
  "kangaroo",
  "moose",
  "beaver",
  "otter",
  "sheep",
  "goat",
  "chicken",
  "fish",
  "dolphin",
  "octopus",
  "crab",
  "seaturtle",
  "crocodile",
  "lizard",
  "snake",
  "trex",
  "dragon",
  "bug",
  "spider",
] as const;
/** Real pets, shown under their own heading in the picker. */
export const PETS = ["zula", "bodie"] as const;
export const AVATARS = [...ANIMALS, ...PETS] as const;
export type AvatarId = (typeof AVATARS)[number];

/** True for an animal or pet on the lists; anything else (null, old values) shows initials. */
export const isAvatar = (value: unknown): value is AvatarId => AVATARS.includes(value as AvatarId);

// Paint behind a reader's initials. Gold is the default and saves as null; the
// others save as "initialsteal" and so on, in the same column as the animals, so
// they reach friends and groups the same way. Colours are in shelf-nav.css.
export const INITIALS_COLORS = ["gold", "clay", "teal", "plum", "sage", "sky"] as const;
export type InitialsColor = (typeof INITIALS_COLORS)[number];

/** What is saved for initials in this colour ("" means null: initials on gold). */
export const initialsValue = (color: InitialsColor) => (color === "gold" ? "" : `initials${color}`);

/** The colour for a saved value; gold for null, animals and anything unknown. */
export const initialsColor = (value: unknown): InitialsColor =>
  INITIALS_COLORS.find((c) => c !== "gold" && value === initialsValue(c)) ?? "gold";

// Names that aren't just the id with a capital.
const NAMES: Partial<Record<AvatarId, string>> = { trex: "T. rex", seaturtle: "Sea turtle" };

/** "hedgehog" → "Hedgehog", for the picker's labels. */
export const avatarName = (id: AvatarId) => NAMES[id] ?? id.charAt(0).toUpperCase() + id.slice(1);
