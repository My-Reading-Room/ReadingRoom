// The pictures a reader can pick (profiles.avatar), by theme: the picker shows one
// theme at a time, in this order. This is the only place they are named: the
// database checks just the format (^[a-z]{1,20}$), so adding one is its SVG in
// public/avatars/ plus its name here, no migration.
export const AVATAR_THEMES = [
  {
    title: "Farm and home",
    ids: ["cat", "dog", "horse", "cow", "bull", "pig", "sheep", "goat", "chicken", "duck"],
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
      "squirrel",
      "rabbit",
      "hedgehog",
      "mouse",
      "bat",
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
      "zebra",
      "rhino",
      "hippo",
      "gorilla",
      "monkey",
      "sloth",
      "panda",
      "redpanda",
      "koala",
      "kangaroo",
    ],
  },
  {
    title: "Sea and ice",
    ids: [
      "whale",
      "narwhal",
      "dolphin",
      "shark",
      "fish",
      "octopus",
      "crab",
      "seaturtle",
      "penguin",
      "walrus",
      "polarbear",
    ],
  },
  {
    title: "Reptiles, frogs and bugs",
    ids: [
      "crocodile",
      "lizard",
      "snake",
      "frog",
      "snail",
      "bug",
      "bee",
      "butterfly",
      "caterpillar",
      "spider",
    ],
  },
  {
    title: "Dinosaurs and legends",
    ids: [
      "dinosaur",
      "trex",
      "stegosaurus",
      "longneck",
      "pterodactyl",
      "dragon",
      "unicorn",
      "phoenix",
      "griffin",
      "nessie",
    ],
  },
  // Real pets.
  { title: "Pets", ids: ["zula", "bodie", "marley", "molly", "zac", "norman"] },
  {
    title: "Reading nook",
    ids: [
      "bookworm",
      "books",
      "openbook",
      "teacup",
      "candle",
      "glasses",
      "armchair",
      "lamp",
      "quill",
      "librarycard",
    ],
  },
  {
    title: "Story characters",
    ids: [
      "wizard",
      "witch",
      "knight",
      "pirate",
      "detective",
      "ghost",
      "robot",
      "astronaut",
      "mermaid",
      "vampire",
      "fairy",
      "alien",
    ],
  },
  {
    title: "Story objects",
    ids: [
      "castle",
      "treasuremap",
      "wand",
      "crystalball",
      "key",
      "rocket",
      "pirateship",
      "magnifier",
    ],
  },
  {
    title: "Plants and seasons",
    ids: ["sunflower", "cactus", "mushroom", "fern", "mapleleaf", "acorn", "pumpkin", "snowman"],
  },
  { title: "Sky", ids: ["sun", "moon", "star", "cloud", "rainbow", "planet"] },
  {
    title: "Treats",
    ids: ["cookie", "croissant", "cupcake", "hotchocolate", "avocado", "strawberry"],
  },
] as const;
export type AvatarId = (typeof AVATAR_THEMES)[number]["ids"][number];
export const AVATARS: readonly AvatarId[] = AVATAR_THEMES.flatMap((theme) => [...theme.ids]);

/** True for a picture on the lists; anything else (null, old values) shows initials. */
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
const NAMES: Partial<Record<AvatarId, string>> = {
  trex: "T. rex",
  seaturtle: "Sea turtle",
  redpanda: "Red panda",
  polarbear: "Polar bear",
  longneck: "Long-neck",
  nessie: "Loch Ness monster",
  books: "Stack of books",
  openbook: "Open book",
  librarycard: "Library card",
  quill: "Quill and ink",
  treasuremap: "Treasure map",
  wand: "Magic wand",
  crystalball: "Crystal ball",
  pirateship: "Pirate ship",
  magnifier: "Magnifying glass",
  mapleleaf: "Maple leaf",
  hotchocolate: "Hot chocolate",
};

/** "hedgehog" → "Hedgehog", for the picker's labels. */
export const avatarName = (id: AvatarId) => NAMES[id] ?? id.charAt(0).toUpperCase() + id.slice(1);
