import { isbn13ForEdition } from "./chapter-sourcing";
import { parseSeriesFromTitle } from "./series-insights";
import { readingPasses } from "./reading-history";
import { isTrackingDate } from "./tracking-start";
import type { BookInput } from "./types";
import type { ShelfEntry } from "./library-changes";

export const goodreadsId = (value: unknown) => {
  const clean =
    typeof value === "number" && !Number.isSafeInteger(value) ? "" : String(value ?? "").trim();
  return /^[0-9]{1,30}$/.test(clean) ? clean : null;
};
export const identityText = (value: unknown) =>
  String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");

type Identity = {
  title?: string | null;
  author?: string | null;
  isbn?: string | null;
  goodreads_book_id?: string | null;
};
const workTitle = (title: unknown) => identityText(parseSeriesFromTitle(title)?.title ?? title);
export function matchGoodreadsBook<B extends Identity>(input: Identity, books: B[]) {
  const sourceId = goodreadsId(input.goodreads_book_id);
  const isbn = isbn13ForEdition(input.isbn);
  const title = workTitle(input.title);
  const author = identityText(input.author);
  const ranked = [
    ["Goodreads Book ID", sourceId ? books.filter((b) => b.goodreads_book_id === sourceId) : []],
    ["Edition ISBN", isbn ? books.filter((b) => isbn13ForEdition(b.isbn) === isbn) : []],
    [
      author ? "Title and author" : "Unique title",
      title
        ? books.filter(
            (b) => workTitle(b.title) === title && (!author || identityText(b.author) === author),
          )
        : [],
    ],
  ] as const;
  for (const [method, candidates] of ranked) {
    if (!candidates.length) continue;
    const book = candidates.length === 1 ? candidates[0] : null;
    const differentId = book?.goodreads_book_id && sourceId && book.goodreads_book_id !== sourceId;
    const existingIsbn = isbn13ForEdition(book?.isbn);
    const differentISBN = book && isbn && existingIsbn && isbn !== existingIsbn;
    if (!book || (method !== "Goodreads Book ID" && (differentId || differentISBN))) {
      return { kind: "conflict" as const, method, candidates };
    }
    return { kind: "match" as const, method, book };
  }
  // A same-title different-author record must be an explicit separate-copy decision.
  const titles = title ? books.filter((b) => workTitle(b.title) === title) : [];
  if (titles.length)
    return { kind: "conflict" as const, method: "Different author or edition", candidates: titles };
  return { kind: "new" as const, method: "New library book" };
}

const DEFAULT_SHELVES = new Set([
  "read",
  "currently-reading",
  "to-read",
  "tbr",
  "finished",
  "dnf",
  "did-not-finish",
  "favorites",
  "favorite",
]);
export function goodreadsShelves(names: string, positions: string): ShelfEntry[] {
  const entries = new Map<string, ShelfEntry>();
  for (const item of [...names.split(","), ...positions.split(",")]) {
    const match = item.trim().match(/^(.*?)\s*\(#([0-9]+)\)$/u);
    const name = (match?.[1] ?? item).normalize("NFKC").trim();
    const key = name.toLowerCase();
    if (!key || key.length > 120 || DEFAULT_SHELVES.has(key)) continue;
    const position = Number(match?.[2] ?? 0);
    const value = position > 0 && position < 2 ** 31 ? position : null;
    const previous = entries.get(key);
    if (
      !previous ||
      (value !== null && (previous.position === null || value < previous.position))
    ) {
      entries.set(key, { key, name, position: value });
    }
  }
  return [...entries.values()];
}

export function sourceDate(raw: unknown, kind: "pass" | "event") {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  if (kind === "pass" && isTrackingDate(value)) return value;
  const timestamp = value.replace(/ (\d{2}:\d{2}:\d{2}) UTC$/i, "T$1Z");
  const m = timestamp.match(
    /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i,
  );
  if (!m || !isTrackingDate(m[1]) || Number(m[2]) > 23 || Number(m[3]) > 59 || Number(m[4]) > 59)
    return null;
  const time = new Date(timestamp);
  if (Number.isNaN(time.getTime())) return null;
  return kind === "pass" ? m[1] : time.toISOString().slice(0, 10);
}

export type DateEvidence = Identity & {
  type: "reading" | "finished" | "tbr";
  start: string | null;
  end: string | null;
  date: string | null;
  invalid?: boolean;
};
const missing = (value: unknown) => !value || /^\(not provided\)$/i.test(String(value).trim());
const asRecord = (value: unknown) =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const getText = (value: unknown) =>
  typeof value === "string" && !missing(value) ? value.trim() : undefined;

export function parseGoodreadsDateEvidence(
  text: string,
  source: "passes" | "activity",
): DateEvidence[] {
  const raw: unknown = JSON.parse(text);
  if (!Array.isArray(raw))
    throw new Error("Choose a Goodreads reading_sessions.json or activity.json export.");
  if (source === "passes") {
    const records = raw.map(asRecord).filter((r) => !Object.hasOwn(r, "explanation"));
    if (
      !records.length ||
      !records.some((r) => Object.hasOwn(r, "book") && Object.hasOwn(r, "state"))
    ) {
      throw new Error("This file does not contain Goodreads reading passes.");
    }
    return records.flatMap((r) => {
      if (!["READING", "COMPLETED"].includes(String(r.state))) return [];
      const start = sourceDate(r.started_at, "pass"),
        end = sourceDate(r.ended_at, "pass");
      return [
        {
          title: getText(r.book),
          author: getText(r.author),
          isbn: getText(r.isbn13 ?? r.isbn),
          goodreads_book_id: goodreadsId(r.book_id),
          type: r.state === "READING" ? "reading" : "finished",
          start,
          end,
          date: null,
          invalid:
            (!start && !missing(r.started_at)) ||
            (!end && !missing(r.ended_at)) ||
            Boolean(start && end && start > end),
        },
      ];
    });
  }
  const activity = raw.map(asRecord).find((x) => Array.isArray(x.activities));
  if (!activity) throw new Error("This file does not contain Goodreads activity events.");
  // The feed mirrors some events and may contain other people's activity.
  return (activity.activities as unknown[])
    .map(asRecord)
    .filter((r) => r.activity_type === "BookStatusWantToRead")
    .map((r) => ({
      // The personal export records book titles in product; activity is commonly blank.
      title: getText(r.product) ?? getText(r.activity),
      author: getText(r.author),
      isbn: getText(r.isbn13 ?? r.isbn),
      goodreads_book_id: goodreadsId(r.book_id),
      type: "tbr",
      start: null,
      end: null,
      date: sourceDate(r.created_at, "event"),
      invalid: !sourceDate(r.created_at, "event"),
    }));
}

export function planDateEvidence<B extends BookInput & { id: string }>(
  input: DateEvidence[],
  books: B[],
  today: string,
) {
  const buckets = new Map<B, DateEvidence[]>();
  const methods = new Map<B, Set<string>>();
  const issues: { label: string; reason: string }[] = [];
  const counts = {
    scanned: input.length,
    matched: 0,
    fillable: 0,
    populated: 0,
    ambiguous: 0,
    invalid: 0,
    unmatched: 0,
  };
  const note = (label: string, reason: string) => issues.push({ label, reason });
  for (const record of input) {
    const label = record.title ?? "Untitled Goodreads record";
    if (
      record.invalid ||
      [record.start, record.end, record.date].some((d) => d && d > today) ||
      (record.start && record.end && record.start > record.end)
    ) {
      counts.invalid++;
      note(label, "Invalid, incomplete, or future source date.");
      continue;
    }
    const match = matchGoodreadsBook(record, books);
    if (match.kind !== "match") {
      counts[match.kind === "conflict" ? "ambiguous" : "unmatched"]++;
      note(
        label,
        match.kind === "conflict"
          ? "Multiple or conflicting library editions."
          : "No matching library book.",
      );
      continue;
    }
    counts.matched++;
    const confidence = methods.get(match.book) ?? new Set<string>();
    confidence.add(match.method);
    methods.set(match.book, confidence);
    const rows = buckets.get(match.book) ?? [];
    rows.push(record);
    buckets.set(match.book, rows);
  }
  const changes = [...buckets].flatMap(([book, rows]) => {
    const fields: Record<string, string> = {};
    const passes = readingPasses(book);
    const unique = (values: (string | null | undefined)[]) => [
      ...new Set(values.filter((d): d is string => isTrackingDate(d))),
    ];
    const recordedFinishes = unique(passes.filter((p) => p.status === "finished").map((p) => p.finished_on));
    const jsonFinishes = unique(rows.filter((r) => r.type === "finished").map((r) => r.end));
    // Only infer a missing completion when the JSON has exactly one candidate,
    // never when multiple reading passes suggest a historical reread.
    const completed =
      book.finished_on ||
      (recordedFinishes.length === 1 ? recordedFinishes[0] : null) ||
      (book.status === "finished" && jsonFinishes.length === 1 ? jsonFinishes[0] : null);
    const possible =
      book.status === "reading"
        ? rows.filter((r) => r.type === "reading" && !r.end)
        : book.status === "finished" && completed
          ? rows.filter((r) => r.type === "finished" && r.end === completed)
          : [];
    const starts = unique(possible.map((r) => r.start));
    const ambiguousPass = recordedFinishes.length > 1 ||
      (book.status === "finished" && !book.finished_on && jsonFinishes.length > 1);
    if (book.started_on) counts.populated++;
    else if (
      !ambiguousPass && starts.length === 1 &&
      (!completed || book.status === "reading" || starts[0] <= completed)
    )
      fields.started_on = starts[0];
    else if (
      ambiguousPass || starts.length > 1 ||
      (book.status === "finished" && rows.some((r) => r.type === "finished" && r.start))
    ) {
      counts.ambiguous++;
      note(
        book.title ?? "Unknown book",
        "No single start date agrees with the recorded reading pass.",
      );
    }
    if (
      !book.finished_on &&
      book.status === "finished" &&
      isTrackingDate(completed) &&
      possible.some((r) => r.end === completed) &&
      jsonFinishes.length === 1 &&
      recordedFinishes.length <= 1 &&
      (book.started_on ?? fields.started_on ?? completed) <= completed
    ) {
      fields.finished_on = completed;
    } else if (book.finished_on) counts.populated++;
    const boundary = unique([
      book.started_on,
      book.finished_on,
      fields.started_on,
      fields.finished_on,
      ...passes.flatMap((p) => [p.started_on, p.finished_on]),
    ]).sort()[0];
    const tbrRows = rows.filter((r) => r.type === "tbr");
    const tbrDates = unique(tbrRows.map((r) => r.date)).filter((d) => !boundary || d <= boundary);
    if (book.tbr_added_on) counts.populated++;
    else if (tbrDates.length === 1 && (boundary || book.status === "tbr"))
      fields.tbr_added_on = tbrDates[0];
    else if (tbrRows.length) {
      counts.ambiguous++;
      note(
        book.title ?? "Unknown book",
        "Want to Read actions do not identify one date before the first reading milestone.",
      );
    }
    if (!Object.keys(fields).length) return [];
    return [{ book, fields, methods: [...(methods.get(book) ?? [])] }];
  });
  counts.fillable = changes.length;
  return { changes, issues, counts };
}
