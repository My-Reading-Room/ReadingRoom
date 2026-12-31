// Hardcover catalog search and lookups (docs.hardcover.app). Book data only: Hardcover's
// terms forbid public sites from using its user data (libraries, ratings, lists).
//
// SECURITY: the token must only ever be supplied by server code (src/utils/catalog-server.ts),
// scoped to read:catalog:search. Hardcover forbids sending it from a browser.
import { z } from "zod";

import { coverByISBN, normalizeGenres, plainTextDescription, type CatalogBook } from "./catalog";

const ENDPOINT = "https://api.hardcover.app/v1/graphql";
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const CACHE_MAX = 300;
const TIMEOUT_MS = 6000;

export type HardcoverAuth = { token: string; userAgent: string };

// --- Responses, checked before use. Anything unexpected drops the record, never guesses. ----

const id = z.coerce.number().int().positive().max(1e12);
const text = (max: number) =>
  z
    .string()
    .nullish()
    .transform((value) => value?.trim().slice(0, max) || "");
const year = z
  .number()
  .int()
  .nullish()
  .transform((value) => (value && value >= 1 && value <= 2100 ? value : null));
const pages = z
  .number()
  .int()
  .nullish()
  .transform((value) => (value && value > 0 && value <= 100_000 ? value : null));
const isbn = z
  .string()
  .nullish()
  .transform((value) => (value && /^(\d{9}[\dX]|\d{13})$/.test(value) ? value : ""));
const contributors = z
  .array(
    z.object({
      author: z.object({ name: z.string().nullish() }).nullish(),
      contribution: z.string().nullish(),
    }),
  )
  .nullish()
  .catch(null);
const tagged = z
  .record(z.string(), z.array(z.object({ tag: z.string() }).catch({ tag: "" })))
  .nullish()
  .catch(null);

/** A book's main series and its place in it; collections ("Classic Collection") are skipped. */
const featuredSeries = z
  .object({
    position: z.number().nonnegative().max(9999).nullish(),
    collection: z.boolean().nullish(),
    details: text(80), // the position as written: "4", "2.5", or a box set's "1-3"
    series: z.object({
      id,
      name: text(200),
      primary_books_count: z.number().int().nonnegative().nullish(),
    }),
  })
  .nullish()
  .catch(null);

const searchDoc = z.object({
  id,
  title: text(500),
  author_names: z.array(z.string()).nullish().catch(null),
  release_year: year,
  pages,
  isbns: z.array(z.string()).nullish().catch(null),
  genres: z.array(z.string()).nullish().catch(null),
  users_count: z.number().int().nonnegative().nullish().catch(null),
  featured_series: featuredSeries,
});

const book = z.object({
  id,
  title: text(500),
  release_year: year,
  description: text(20000),
  cached_contributors: contributors,
  cached_tags: tagged,
  cached_featured_series: featuredSeries,
});

const edition = z.object({
  id,
  title: text(500),
  isbn_10: isbn,
  isbn_13: isbn,
  pages,
  edition_format: text(80),
  release_date: text(10),
  release_year: year,
  reading_format: z.object({ format: z.string().nullish() }).nullish().catch(null),
  publisher: z
    .object({ name: text(300) })
    .nullish()
    .catch(null),
  book,
});

type SearchDoc = z.infer<typeof searchDoc>;
type Book = z.infer<typeof book>;
type Edition = z.infer<typeof edition>;

// Depth stays at 2 (Hardcover plans a maximum of 3), using the book's cached JSON columns.
const BOOK_FIELDS =
  "id title release_year description cached_contributors cached_tags cached_featured_series";
const EDITION_FIELDS = `id title isbn_10 isbn_13 pages edition_format release_date release_year
  reading_format { format } publisher { name } book { ${BOOK_FIELDS} }`;

// --- Mapping to the app's catalog shape. Covers come from Open Library by ISBN (no new host). --

/** Primary authors, or everyone credited when no role is given. */
function authorsOf(list: Book["cached_contributors"]): string {
  const credited = (list || []).filter((c) => c.author?.name?.trim());
  const authors = credited.filter((c) => !c.contribution || c.contribution === "Author");
  return (authors.length ? authors : credited)
    .slice(0, 3)
    .map((c) => c.author!.name!.trim())
    .join(", ")
    .slice(0, 300);
}

const genresOf = (tags: Book["cached_tags"]) =>
  normalizeGenres((tags?.Genre || []).map((t) => t.tag).filter(Boolean));

/** Hardcover formats: "Hardcover", "Paperback", … or, for ebooks and audio, a reading format. */
function bindingOf(e: Edition): string {
  if (e.edition_format) return e.edition_format;
  const format = e.reading_format?.format?.toLowerCase() || "";
  return format === "ebook" ? "ebook" : format === "audiobook" ? "audio" : "";
}

export type BookSeries = { series_name: string; series_number: number; series_id: number };

/** A series needs this many main books; Hardcover also files single novels as "series". */
const MIN_SERIES_BOOKS = 2;

/**
 * The series fields for a book, or null when it isn't really in one: collections, unnumbered
 * entries, box sets ("1-3"), and one-book "series" named after the novel ("The Martian, #1").
 * The same rules the Dec 31, 2026 prod backfill used.
 */
function seriesOf(featured: z.infer<typeof featuredSeries>): BookSeries | null {
  if (
    !featured ||
    featured.collection ||
    featured.position == null ||
    !featured.series.name ||
    featured.details.includes("-") ||
    (featured.series.primary_books_count ?? 0) < MIN_SERIES_BOOKS
  )
    return null;
  return {
    series_name: featured.series.name,
    series_number: featured.position,
    series_id: featured.series.id,
  };
}

const seriesFields = (series: BookSeries | null) =>
  series ? { series_name: series.series_name, series_number: series.series_number } : {};

/** A book from search: a work with many printings, so no ISBN is chosen yet. */
function workFrom(doc: SearchDoc): CatalogBook {
  const isbns = (doc.isbns || []).filter((value) => /^\d{13}$/.test(value));
  return {
    kind: "work",
    source: "hardcover",
    key: `hardcover:${doc.id}`,
    work_key: "",
    title: doc.title || "Untitled",
    author: (doc.author_names || []).slice(0, 3).join(", ").slice(0, 300) || "Unknown author",
    published_year: doc.release_year,
    original_published_year: doc.release_year,
    edition_year: null,
    binding: null,
    cover_url: coverByISBN(isbns[0]),
    page_count: doc.pages,
    description: "",
    isbn: "",
    genres: normalizeGenres(doc.genres || []),
    edition_count: null,
    ...seriesFields(seriesOf(doc.featured_series)),
  };
}

/** One printing, with the book's own details. */
function editionFrom(e: Edition): CatalogBook {
  const editionYear = Number(e.release_date.slice(0, 4)) || e.release_year;
  const number = e.isbn_13 || e.isbn_10;
  return {
    kind: "edition",
    source: "hardcover",
    key: `hardcover:${e.id}`,
    edition_key: `hardcover:${e.id}`,
    work_key: "",
    title: e.title || e.book.title || "Untitled",
    author: authorsOf(e.book.cached_contributors) || "Unknown author",
    published_year: editionYear || e.book.release_year,
    edition_year: editionYear || null,
    original_published_year: e.book.release_year,
    binding: bindingOf(e),
    cover_url: coverByISBN(number),
    page_count: e.pages,
    description: plainTextDescription(e.book.description),
    publisher: e.publisher?.name || "",
    isbn: number,
    genres: genresOf(e.book.cached_tags),
    edition_count: 1,
    ...seriesFields(seriesOf(e.book.cached_featured_series)),
  };
}

// --- Ranking. Hardcover's search needs every word in one field, so "Dune Frank Herbert" ranks
// study guides titled "...Dune by Frank Herbert" above Dune. Results are re-ordered by how well
// title + author cover the search, with fewer unrelated main-title words and more Hardcover
// readers winning ties.

const CONFIDENT_READERS = 50;
const STOP = new Set(["the", "a", "an", "of", "and", "to", "in", "on", "for", "by"]);
const AID =
  /\b(summary|study guide|book guide|literature guide|reading guide|novel study|analysis|workbook|companion|trivia|spark ?notes|cliffs? ?notes)\b/i;

function words(value: string): Set<string> {
  return new Set(
    value
      .toLowerCase()
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/'s\b/g, "")
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter(Boolean),
  );
}

type Ranked = Pick<SearchDoc, "title" | "author_names" | "users_count">;

/** How `doc` matches `query`: share of words found, unrelated main-title words, study aids. */
function fit(query: string, doc: Ranked) {
  const wanted = words(query);
  const title = words(doc.title);
  // Subtitle words ("Dune: Deluxe Edition", "The Hobbit, or There and Back Again") don't count.
  const main = words(doc.title.split(/[:(,]/)[0]);
  const author = words((doc.author_names || []).join(" "));
  let covered = 0;
  for (const word of wanted) if (title.has(word) || author.has(word)) covered++;
  let extra = 0;
  for (const word of main) if (!wanted.has(word) && !STOP.has(word)) extra++;
  return {
    coverage: wanted.size ? covered / wanted.size : 0,
    extra,
    aid: AID.test(doc.title) && !AID.test(query),
    anonymous: !author.size,
  };
}

/** Higher is a better match for `query`. Exported for tests. */
export function matchScore(query: string, doc: Ranked): number {
  const { coverage, extra, aid, anonymous } = fit(query, doc);
  return (
    coverage * 10 -
    (aid ? 5 : 0) -
    (anonymous ? 1 : 0) -
    Math.min(extra, 6) * 0.5 +
    Math.log10((doc.users_count || 0) + 1) * 0.6
  );
}

/**
 * Every searched word is in the title or author, the main title has nothing else, and enough
 * readers have it that it's likely the book meant (not a graphic novel or companion edition).
 */
function confidentMatch(query: string, doc: Ranked): boolean {
  const { coverage, extra, aid } = fit(query, doc);
  return coverage === 1 && extra === 0 && !aid && (doc.users_count || 0) >= CONFIDENT_READERS;
}

/** Search hits re-ordered by matchScore; Hardcover's order breaks exact ties. */
function ranked(query: string, docs: SearchDoc[]): SearchDoc[] {
  return docs
    .map((doc, index) => ({ doc, index, score: matchScore(query, doc) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(({ doc }) => doc);
}

/** Rows that pass the schema; others are dropped one by one. */
function rows<T>(schema: z.ZodType<T>, value: unknown): T[] {
  return (Array.isArray(value) ? value : []).flatMap((row) => {
    const parsed = schema.safeParse(row);
    return parsed.success ? [parsed.data] : [];
  });
}

// --- Transport: one POST per call, cached, and paused after a 429 so fallbacks take over. -----

const cache = new Map<string, { expires: number; data: unknown }>();
let pausedUntil = 0;

/** Test helper: forget cached responses and any rate-limit pause. */
export function resetHardcover(): void {
  cache.clear();
  pausedUntil = 0;
}

async function request(
  auth: HardcoverAuth,
  query: string,
  variables: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const body = JSON.stringify({ query, variables });
  const hit = cache.get(body);
  if (hit && hit.expires > Date.now()) return hit.data as Record<string, unknown>;
  if (Date.now() < pausedUntil) throw new Error("Hardcover rate limit; using other catalogs.");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: /^bearer /i.test(auth.token) ? auth.token : `Bearer ${auth.token}`,
        "User-Agent": auth.userAgent,
      },
      body,
    });
    if (response.status === 429) {
      const wait = Math.min(Math.max(Number(response.headers?.get("Retry-After")) || 60, 1), 3600);
      pausedUntil = Date.now() + wait * 1000;
    }
    if (!response.ok) throw new Error(`Hardcover lookup failed (${response.status})`);
    const json = (await response.json()) as { data?: Record<string, unknown>; errors?: unknown };
    if (json.errors || !json.data) throw new Error("Hardcover returned an error.");
    cache.delete(body);
    cache.set(body, { expires: Date.now() + CACHE_TTL_MS, data: json.data });
    while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
    return json.data;
  } finally {
    clearTimeout(timer);
  }
}

// --- What the app calls. Each throws on failure so the caller can fall back. ------------------

/** A Hardcover key ("hardcover:123") as its number, or null. */
export function hardcoverId(key: unknown): number | null {
  const match = /^hardcover:(\d{1,12})$/.exec(String(key ?? ""));
  return match ? Number(match[1]) : null;
}

/** One page of Hardcover book search results that pass the schema. */
async function searchDocs(auth: HardcoverAuth, query: string): Promise<SearchDoc[]> {
  const data = await request(
    auth,
    `query ($q: String!) { search(query: $q, query_type: "book", per_page: 25, page: 1) { results } }`,
    { q: query },
  );
  const results = (data.search as { results?: { hits?: { document?: unknown }[] } } | null)
    ?.results;
  return rows(
    searchDoc,
    (results?.hits || []).map((hit) => hit?.document),
  );
}

/** Search by title, author or ISBN. An ISBN finds the exact printing. */
export async function searchHardcover(auth: HardcoverAuth, query: string): Promise<CatalogBook[]> {
  const digits = query.replace(/[-\s]/g, "");
  if (/^(\d{9}[\dX]|\d{13})$/i.test(digits)) {
    const value = digits.toUpperCase();
    const data = await request(
      auth,
      `query ($isbn: String!) { editions(where: {_or: [{isbn_13: {_eq: $isbn}}, {isbn_10: {_eq: $isbn}}]}, limit: 5) { ${EDITION_FIELDS} } }`,
      { isbn: value },
    );
    const found = rows(edition, data.editions).map(editionFrom);
    if (found.length) return found;
  }
  // No confident match usually means the author's name hid the book: retry without the last
  // one or two words (typically the author), then rank everything against the full search.
  let docs = await searchDocs(auth, query);
  const parts = query.trim().split(/\s+/);
  for (let drop = 1; drop <= 2 && parts.length - drop >= 1; drop++) {
    if (docs.some((doc) => confidentMatch(query, doc))) break;
    const more = await searchDocs(auth, parts.slice(0, -drop).join(" ")).catch(() => []);
    const seen = new Set(docs.map((doc) => doc.id));
    docs = [...docs, ...more.filter((doc) => !seen.has(doc.id))];
  }
  return ranked(query, docs).slice(0, 15).map(workFrom);
}

/** Printings of a Hardcover book, most-read first. */
export async function hardcoverEditions(auth: HardcoverAuth, key: string): Promise<CatalogBook[]> {
  const bookId = hardcoverId(key);
  if (!bookId) return [];
  const data = await request(
    auth,
    `query ($id: Int!) { editions(where: {book_id: {_eq: $id}}, order_by: {users_count: desc}, limit: 50) { ${EDITION_FIELDS} } }`,
    { id: bookId },
  );
  return rows(edition, data.editions).map(editionFrom);
}

/**
 * Fetch a chosen result again by its Hardcover id (#19: nothing the browser sends is
 * trusted). An edition key gives that printing; a book key gives its default printing.
 */
export async function fetchHardcoverBook(
  auth: HardcoverAuth,
  ref: { kind: "work" | "edition"; key: string; edition_key?: string },
): Promise<CatalogBook | null> {
  const editionId = hardcoverId(ref.edition_key || (ref.kind === "edition" ? ref.key : ""));
  if (editionId) {
    const data = await request(
      auth,
      `query ($id: Int!) { editions_by_pk(id: $id) { ${EDITION_FIELDS} } }`,
      { id: editionId },
    );
    const [found] = rows(edition, [data.editions_by_pk]);
    return found ? editionFrom(found) : null;
  }
  const bookId = ref.kind === "work" ? hardcoverId(ref.key) : null;
  if (!bookId) return null;
  const data = await request(
    auth,
    `query ($id: Int!) { books_by_pk(id: $id) { default_physical_edition_id default_ebook_edition_id } }`,
    { id: bookId },
  );
  const picked = data.books_by_pk as Record<string, unknown> | null;
  const fallbackId = picked?.default_physical_edition_id ?? picked?.default_ebook_edition_id;
  return fallbackId && hardcoverId(`hardcover:${fallbackId}`)
    ? fetchHardcoverBook(auth, { kind: "edition", key: `hardcover:${fallbackId}` })
    : null;
}

// --- Series. -----------------------------------------------------------------------------------

const seriesInfo = z.object({
  id,
  name: text(200),
  primary_books_count: z.number().int().nonnegative().nullish(),
  is_completed: z.boolean().nullish(),
});
const seriesEntry = z.object({
  position: z.number().nonnegative().max(9999),
  details: text(80),
  book: z.object({
    id,
    title: text(500),
    release_year: year,
    cached_contributors: contributors,
  }),
});
const seriesDoc = z.object({
  id,
  name: text(200),
  author_name: text(300),
  readers_count: z.number().int().nonnegative().nullish().catch(null),
});

export type SeriesEntry = {
  position: number;
  title: string;
  author: string;
  year: number | null;
  /** A numbered main book (1…total), not a novella, part or later add-on. */
  main: boolean;
};
export type SeriesView = {
  name: string;
  total: number | null;
  completed: boolean | null;
  entries: SeriesEntry[];
};

/** The series an exact printing belongs to (by ISBN), or null. */
export async function hardcoverBookSeries(
  auth: HardcoverAuth,
  isbnValue: string,
): Promise<BookSeries | null> {
  const value = isbnValue.replace(/[-\s]/g, "").toUpperCase();
  if (!/^(\d{9}[\dX]|\d{13})$/.test(value)) return null;
  const data = await request(
    auth,
    `query ($isbn: String!) { editions(where: {_or: [{isbn_13: {_eq: $isbn}}, {isbn_10: {_eq: $isbn}}]}, limit: 1) { book { cached_featured_series } } }`,
    { isbn: value },
  );
  const [found] = rows(
    z.object({ book: z.object({ cached_featured_series: featuredSeries }) }),
    data.editions,
  );
  return found ? seriesOf(found.book.cached_featured_series) : null;
}

/** A series by name: same name, preferring the given author, then the most readers. */
async function seriesIdByName(
  auth: HardcoverAuth,
  name: string,
  author: string,
): Promise<number | null> {
  const data = await request(
    auth,
    `query ($q: String!) { search(query: $q, query_type: "series", per_page: 10, page: 1) { results } }`,
    { q: name },
  );
  const results = (data.search as { results?: { hits?: { document?: unknown }[] } } | null)
    ?.results;
  const wanted = [...words(name)].join(" ");
  const authorWords = words(author);
  const same = rows(
    seriesDoc,
    (results?.hits || []).map((hit) => hit?.document),
  )
    .filter((doc) => [...words(doc.name)].join(" ") === wanted)
    .map((doc) => ({
      doc,
      byAuthor: [...words(doc.author_name)].some((word) => authorWords.has(word)) ? 1 : 0,
    }))
    .sort(
      (a, b) => b.byAuthor - a.byAuthor || (b.doc.readers_count || 0) - (a.doc.readers_count || 0),
    );
  return same[0]?.doc.id ?? null;
}

/**
 * A series' books in reading order, found from a printing's ISBN or else the series name.
 * One entry per position: the most-read book there, skipping box sets ("1-3") and split
 * editions ("1, part 2/2"), which Hardcover files at the same positions.
 */
export async function hardcoverSeries(
  auth: HardcoverAuth,
  lookup: { isbn?: string | null; name?: string | null; author?: string | null },
): Promise<SeriesView | null> {
  const byIsbn = lookup.isbn ? await hardcoverBookSeries(auth, lookup.isbn) : null;
  const seriesId =
    byIsbn?.series_id ??
    (lookup.name ? await seriesIdByName(auth, lookup.name, lookup.author || "") : null);
  if (!seriesId) return null;
  const data = await request(
    auth,
    `query ($id: Int!) {
      series_by_pk(id: $id) { id name primary_books_count is_completed }
      book_series(where: {series_id: {_eq: $id}, position: {_is_null: false}, book: {compilation: {_eq: false}}},
        order_by: [{position: asc}, {book: {users_count: desc}}], limit: 250) {
        position details book { id title release_year cached_contributors }
      }
    }`,
    { id: seriesId },
  );
  const [info] = rows(seriesInfo, [data.series_by_pk]);
  if (!info) return null;
  const total = info.primary_books_count || null;
  const seen = new Set<number>();
  const entries: SeriesEntry[] = [];
  for (const row of rows(seriesEntry, data.book_series)) {
    if (seen.has(row.position) || /-|part/i.test(row.details)) continue;
    seen.add(row.position);
    entries.push({
      position: row.position,
      title: row.book.title,
      author: authorsOf(row.book.cached_contributors),
      year: row.book.release_year,
      main:
        Number.isInteger(row.position) && row.position >= 1 && (!total || row.position <= total),
    });
  }
  return { name: info.name, total, completed: info.is_completed ?? null, entries };
}
