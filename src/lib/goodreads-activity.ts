import { matchGoodreadsBook } from "./goodreads-review";
import type { UserBook } from "./types";

const KINDS: Record<string, string> = {
  BookStatusWantToRead: "Marked want to read",
  BookStatusRead: "Marked read",
  BookStatusReading: "Marked currently reading",
  BookStatusDidNotFinish: "Marked did not finish",
  BookRating: "Rated a book",
};
function record(x: unknown): Record<string, unknown> {
  return x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {};
}

export function parseGoodreadsActivity(input: unknown, books: UserBook[]) {
  const pieces = Array.isArray(input) ? input.map(record) : [record(input)];
  const primary = pieces.flatMap((x) =>
    Array.isArray(x.activities) ? x.activities.map(record) : [],
  );
  const names = new Map<string, number>();
  for (const row of primary)
    if (typeof row.user === "string" && row.user !== "(not provided)") {
      names.set(row.user, (names.get(row.user) ?? 0) + 1);
    }
  const ranked = [...names].sort((a, b) => b[1] - a[1]);
  // Feed exports can include other accounts. Only add rows belonging to the
  // unambiguous owner identified by the primary activity stream.
  const owner = ranked.length && ranked[0][1] > (ranked[1]?.[1] ?? 0) ? ranked[0][0] : null;
  if (!primary.length) throw new Error("Choose a Goodreads activity.json export.");
  const inbox = owner
    ? pieces.flatMap((x) =>
        Array.isArray(x.feeds) ? x.feeds.map(record).filter((entry) => entry.user === owner) : [],
      )
    : [];
  const output = new Map<
    string,
    { action: string; time: string; title: string | null; bookId: string | null }
  >();
  for (const row of [...primary, ...inbox]) {
    if (
      owner &&
      typeof row.user === "string" &&
      row.user !== "(not provided)" &&
      row.user !== owner
    )
      continue;
    const type = typeof row.activity_type === "string" ? row.activity_type : "";
    if (!Object.hasOwn(KINDS, type) || typeof row.created_at !== "string") continue;
    const raw = row.created_at.trim().replace(" UTC", "Z").replace(" ", "T");
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(raw)) continue;
    const millis = Date.parse(raw);
    if (!Number.isFinite(millis)) continue;
    const time = new Date(millis).toISOString();
    const text = typeof row.activity === "string" ? row.activity : "";
    const title =
      (
        text.match(/['’]s review of (.+)$/u)?.[1] ??
        text.match(/^(?:Read status for book|Reading status for book|Want to read) (.+)$/i)?.[1]
      )
        ?.trim()
        .slice(0, 500) || null;
    const match = title ? matchGoodreadsBook({ title }, books) : null;
    const key = `${type}|${time}`;
    const existing = output.get(key);
    if (existing && (!title || existing.title === title)) continue;
    output.set(existing?.title && title ? `${key}|${title.toLowerCase()}` : key, {
      action: KINDS[type],
      time,
      title,
      bookId: match?.kind === "match" ? match.book.id : null,
    });
  }
  return [...output]
    .map(([key, value]) => ({ key, ...value }))
    .sort((a, b) => b.time.localeCompare(a.time));
}

export function previewGoodreadsReview(input: unknown, book: UserBook) {
  const rows = (Array.isArray(input) ? input : [])
    .map(record)
    .filter((r) => typeof r.book === "string");
  const owners = new Set(
    rows.map((r) => r.user).filter((v) => typeof v === "string" && v !== "(not provided)"),
  );
  if (owners.size !== 1) return null;
  const matched = rows.filter(
    (r) =>
      owners.has(r.user) &&
      typeof r.review === "string" &&
      r.review.trim().length > 0 &&
      r.review !== "(not provided)" &&
      matchGoodreadsBook({ title: String(r.book) }, [book]).kind === "match",
  );
  if (matched.length !== 1) return null;
  const row = matched[0];
  const value = Number(row.rating);
  return {
    body: String(row.review).slice(0, 8000),
    rating: value >= 0.25 && value <= 5 && Number.isInteger(value * 4) ? value : null,
    spoiler: /^(?:yes|true)$/i.test(String(row.includes_spoilers)),
  };
}
