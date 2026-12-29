// Rules for the shelf shown on every page (ShelfHeader on laptops, ShelfStack on
// phones). Purely presentational: order, size, colour and wording, never data.
import { shelfBookSize, type ShelfBook } from "./shelf";

/** The columns the shelf needs; loaded by getShelfBooks() in src/data/shelf.ts. */
export type HeaderBook = ShelfBook & {
  author: string;
  genres: string[];
  current_page: number;
  cover_url: string | null;
};

/** Board colour for each saved shelf_settings.finish. */
export const SHELF_BOARD: Record<string, string> = {
  walnut: "#a8703c",
  oak: "#d0a768",
  slate: "#5e6d74",
};

const STATUS_WORDS: Record<string, string> = {
  reading: "reading now",
  tbr: "want to read",
  finished: "finished",
  dnf: "set aside",
};
/** Short status note beside a lying spine in the phone stack. */
export const STACK_NOTE: Record<string, string> = {
  reading: "reading",
  tbr: "to read",
  finished: "finished",
  dnf: "set aside",
};

/** Books being read first, then everything else in its saved shelf order. */
export function headerShelfOrder<B extends ShelfBook>(books: B[]): B[] {
  const reading = (b: B) => (b.status === "reading" ? 0 : 1);
  return [...books].sort(
    (a, b) =>
      reading(a) - reading(b) ||
      (a.shelf_order || 0) - (b.shelf_order || 0) ||
      a.title.localeCompare(b.title),
  );
}

/** Full accessible name for a spine link: "Dracula by Bram Stoker, want to read". */
export function spineLabel(book: Pick<HeaderBook, "title" | "author" | "status">): string {
  const by = book.author?.trim() ? ` by ${book.author.trim()}` : "";
  return `${book.title}${by}, ${STATUS_WORDS[book.status] ?? book.status}`;
}

/** Title as printed on a spine: drops "(Series, #1)" and subtitles; the label keeps it all. */
export function spineTitle(title: string): string {
  const short = title
    .replace(/\s*\([^)]*\)\s*$/, "")
    .split(/:\s/)[0]
    .trim();
  return short || title;
}

/** Spine paints with their ink; every pair is at least 4.5:1 (tested). */
export const SPINE_PALETTE: readonly (readonly [bg: string, ink: string])[] = [
  ["#e3a857", "#2b1a0e"],
  ["#17465a", "#fbf3df"],
  ["#a94e34", "#fff3dc"],
  ["#9dbb8b", "#1c3325"],
  ["#6e2327", "#fbebd2"],
  ["#eadfc2", "#2b2417"],
  ["#336d78", "#fdf5e2"],
  ["#cdb67c", "#211c10"],
  ["#7d3e4b", "#fbebd9"],
  ["#51447a", "#fbf0dc"],
  ["#ddb56b", "#2b2114"],
  ["#39415c", "#f6ebcf"],
  ["#879d61", "#1d2a14"],
  ["#d98b5f", "#2a150c"],
  ["#e0afa4", "#3a1b1b"],
  ["#4f6883", "#fdf5e2"],
];

/** Stable paint for a title (same hash as coverColor), so a book keeps its colour. */
export function spineColors(title: string): { bg: string; ink: string } {
  let h = 0;
  for (const c of String(title ?? "")) h = (h * 31 + c.charCodeAt(0)) | 0;
  const [bg, ink] = SPINE_PALETTE[Math.abs(h) % SPINE_PALETTE.length];
  return { bg, ink };
}

/** 24×24 symbols painted at the foot of a spine. */
export const SPINE_MOTIFS = {
  star: "M12 1l2.6 8.2L23 12l-8.4 2.8L12 23l-2.6-8.2L1 12l8.4-2.8Z",
  diamond: "M12 1l8 11-8 11-8-11Z",
  leaf: "M12 23V10M12 1c7 6 7 12 0 16C5 13 5 7 12 1Z",
  moon: "M17 3a10 10 0 1 0 4 14A9 9 0 0 1 17 3Z",
  sun: "M12 5a7 7 0 1 0 .1 0Z M12 0v3 M12 21v3 M0 12h3 M21 12h3",
  waves: "M1 9c4-5 7 5 11 0s7 5 11 0M1 16c4-5 7 5 11 0s7 5 11 0",
} as const;
export type SpineMotif = keyof typeof SPINE_MOTIFS;

// First matching rule wins; checked against the book's first genre.
const MOTIF_RULES: [RegExp, SpineMotif][] = [
  [/sci|space|dystop|cyber/i, "star"],
  [/horror|gothic|mystery|thriller|crime|paranormal|vampire/i, "moon"],
  [/fantasy|myth|fairy|magic/i, "diamond"],
  [/adventure|western|sea|travel|histor/i, "waves"],
  [/memoir|biograph|non-?fiction|self|business|science|psych|health|true/i, "sun"],
];

/** Symbol for a book's first genre; a leaf when it has none or nothing matches. */
export function spineMotif(genres: readonly string[] | null | undefined): SpineMotif {
  const first = genres?.find((g) => g.trim()) ?? "";
  return MOTIF_RULES.find(([re]) => re.test(first))?.[1] ?? "leaf";
}

/**
 * Upright spine size in px, scaled from shelfBookSize() (real measurements or
 * page count) into the range the design needs for a readable vertical title.
 */
export function headerSpineSize(book: ShelfBook, compact = false) {
  const { thickness, height } = shelfBookSize(book); // 9–33 and 104–158 → 40–76 × 140–181
  const k = compact ? 0.7 : 1;
  return {
    width: Math.round((40 + (thickness - 9) * 1.5) * k),
    height: Math.round((140 + (height - 104) * 0.75) * k),
  };
}

/** Width of a lying spine in the phone stack, as a % of the row (thicker books are longer). */
export function stackRowWidth(book: ShelfBook): number {
  const { thickness } = shelfBookSize(book);
  return Math.round(76 + ((thickness - 9) / 24) * 24);
}

/** "mix" shows covers only for books being read; otherwise the saved mode decides. */
export const showsCover = (mode: string, book: Pick<ShelfBook, "status">) =>
  mode === "covers" || (mode === "mix" && book.status === "reading");

export const SHELF_FILTERS = [
  ["all", "Everything"],
  ["reading", "Reading"],
  ["tbr", "Want to read"],
  ["finished", "Finished"],
  ["favorites", "Favorites"],
] as const;
export type ShelfFilter = (typeof SHELF_FILTERS)[number][0];
/** The header shows only these, so search and the links keep one line. */
export const HEADER_FILTERS = SHELF_FILTERS.filter(([id]) =>
  ["all", "tbr", "finished"].includes(id),
);

const FILTER_TESTS: Record<ShelfFilter, (b: HeaderBook) => boolean> = {
  all: () => true,
  reading: (b) => b.status === "reading",
  tbr: (b) => b.status === "tbr",
  finished: (b) => b.status === "finished",
  favorites: (b) => b.favorite,
};

/** Books matching a filter and a title/author search, in the order given. */
export function filterShelf(books: HeaderBook[], filter: ShelfFilter, query = ""): HeaderBook[] {
  const q = query.trim().toLowerCase();
  return books.filter(
    (b) => FILTER_TESTS[filter](b) && (!q || `${b.title} ${b.author}`.toLowerCase().includes(q)),
  );
}

export const shelfFilterCount = (books: HeaderBook[], filter: ShelfFilter) =>
  books.filter(FILTER_TESTS[filter]).length;
