// The pictures a reader can pick (profiles.avatar), animals and named pets.
// These lists are the only place they are named: the database checks just the
// format (^[a-z]{1,20}$), so adding one is its SVG in public/avatars/ plus a
// line here, no migration.
// The animals by theme: each theme is a heading in the picker, in this order.
export const ANIMAL_THEMES = [
  {
    title: "Farm and home",
    ids: ["cat", "horse", "cow", "bull", "pig", "sheep", "goat", "chicken"],
  },
  {
    title: "Woodland",
    ids: [
      "fox",
      "wolf",
      "bear",
      "deer",
      "moose",
      "raccoon",
      "badger",
      "beaver",
      "otter",
      "rabbit",
      "hedgehog",
      "mouse",
      "owl",
      "eagle",
    ],
  },
  {
    title: "Safari, jungle and outback",
    ids: [
      "lion",
      "tiger",
      "elephant",
      "giraffe",
      "rhino",
      "gorilla",
      "monkey",
      "panda",
      "koala",
      "kangaroo",
    ],
  },
  {
    title: "Sea and ice",
    ids: ["whale", "dolphin", "shark", "fish", "octopus", "crab", "seaturtle", "penguin"],
  },
  {
    title: "Reptiles, frogs and bugs",
    ids: ["crocodile", "lizard", "snake", "frog", "bug", "spider"],
  },
  { title: "Dinosaurs and dragons", ids: ["dinosaur", "trex", "dragon"] },
] as const;
export const ANIMALS = ANIMAL_THEMES.flatMap((theme) => [...theme.ids]);
/** Real pets, shown under their own heading in the picker. */
export const PETS = ["zula", "bodie", "marley", "molly", "zac", "norman"] as const;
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
