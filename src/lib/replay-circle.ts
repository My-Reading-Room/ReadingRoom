/**
 * The friend cards of an annual Replay: the reader and their accepted friends
 * side by side, awards, and a closer look at the friend whose reading
 * matches best. Every reader's numbers come from the same buildReadingReplay()
 * as their own Replay. Awards name who leads, never who comes last, and need
 * two readers with real data. Pure; the page passes only the result to the browser.
 */
import { comparableBookKey } from "./friend-comparison";
import { WEEKDAYS } from "./reading-habits";
import { readingPasses } from "./reading-history";
import { buildReadingReplay, replayYearPeriod, type ReadingReplay } from "./reading-replay";
import { shortDuration } from "./today";
import { profileTrackingStart } from "./tracking-start";
import type { BookInput, IsoDate, ProfileInput, SessionInput } from "./types";

/** Reading a person needs in the year before their speed or time of day is compared. */
export const MIN_COMPARED_MINUTES = 300;
/** Ratings a person needs in the year before their average is compared. */
export const MIN_COMPARED_RATINGS = 5;
/** Two ratings this close count as agreeing. */
const AGREE_WITHIN = 0.5;

type Reader = {
  id: string;
  name: string;
  recap: ReadingReplay;
  books: BookInput[];
};

export type CircleAward = { label: string; who: string; value: string };
/** One person's year. Null means nothing was recorded, which is not the same as zero. */
export type CircleReader = {
  name: string;
  books: number;
  minutes: number | null;
  pages: number | null;
  genre: string | null;
};
export type SharedBook = {
  title: string;
  author: string | null;
  cover_url: string | null;
  mine: number | null;
  theirs: number | null;
  label: string | null;
};
export type ReplayCircle = {
  /** Friends with reading in the year, in the order given. */
  friends: string[];
  /** The reader first ("You"), then those friends by name; never a ranking. */
  readers: CircleReader[];
  awards: CircleAward[];
  match: {
    name: string;
    /** Books both have finished, in any year. */
    shared: number;
    /** Of those, books both rated, and how many of them within half a star. */
    rated: number;
    agreed: number;
    books: SharedBook[];
    rows: { label: string; mine: string; theirs: string }[];
  } | null;
};

const nf = (n: number) => Math.round(n).toLocaleString("en-US");
const count = (n: number, word: string) => `${nf(n)} ${word}${n === 1 ? "" : "s"}`;
const ratingOf = (book: BookInput) => {
  const rating = Number(book.rating);
  return book.rating != null && rating >= 0.25 && rating <= 5 ? rating : null;
};
const genreOf = (book: BookInput) =>
  (book.genres ?? []).find((g) => typeof g === "string" && g.trim())?.trim() ?? null;
const joined = (names: string[]) =>
  names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/** The key with the largest total, or null when nothing was counted. */
function largest(totals: Map<string, number>): string | null {
  const [top] = [...totals].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return top && top[1] > 0 ? top[0] : null;
}

/** Main genres of the finished books, ignoring differences in capitals. */
function genreTally(books: BookInput[]) {
  const names = new Map<string, string>();
  const totals = new Map<string, number>();
  for (const book of books) {
    const genre = genreOf(book);
    if (!genre) continue;
    const key = genre.toLowerCase();
    names.set(key, names.get(key) ?? genre);
    totals.set(names.get(key)!, (totals.get(names.get(key)!) ?? 0) + 1);
  }
  return totals;
}

const finishedBooks = (r: Reader) => r.recap.finished.map((x) => x.book);

/** One row of the comparison, from the same numbers as that person's own Replay. */
const readerRow = (r: Reader): CircleReader => ({
  name: r.name,
  books: r.recap.finished.length,
  minutes: r.recap.minutes > 0 ? r.recap.minutes : null,
  pages: r.recap.pages > 0 ? r.recap.pages : null,
  genre: largest(genreTally(finishedBooks(r))),
});

/**
 * One award line. Values are compared as they are shown (rounded), so a tie on
 * screen is a tie. Null with fewer than two readers to compare, or when all tie.
 */
function award(
  label: string,
  readers: Reader[],
  value: (r: Reader) => number | null,
  text: (n: number, winner: Reader) => string,
  lowest = false,
): CircleAward | null {
  const scored = readers.flatMap((reader) => {
    const n = value(reader);
    return n != null && n > 0 ? [{ reader, n }] : [];
  });
  if (scored.length < 2) return null;
  const best = (lowest ? Math.min : Math.max)(...scored.map((x) => x.n));
  const winners = scored.filter((x) => x.n === best).map((x) => x.reader);
  if (winners.length === scored.length) return null;
  return { label, who: joined(winners.map((r) => r.name)), value: text(best, winners[0]) };
}

/** Percent of clocked reading time in one part of the day. */
const clockShare = (band: string) => (r: Reader) => {
  const { clock, knownClockMinutes } = r.recap;
  if (knownClockMinutes < MIN_COMPARED_MINUTES) return null;
  const minutes = clock.find((c) => c.id === band)?.minutes ?? 0;
  return Math.round((100 * minutes) / knownClockMinutes);
};
const averageRating = (r: Reader) =>
  r.recap.ratingCount >= MIN_COMPARED_RATINGS && r.recap.averageRating != null
    ? Math.round(r.recap.averageRating * 100) / 100
    : null;
const longestBook = (r: Reader) =>
  finishedBooks(r).reduce<BookInput | null>(
    (best, b) => (Number(b.page_count) > (Number(best?.page_count) || 0) ? b : best),
    null,
  );

function awards(readers: Reader[]): CircleAward[] {
  const stars = (n: number) => `${n.toFixed(2)} stars on average`;
  return [
    award(
      "Most books",
      readers,
      (r) => r.recap.finished.length,
      (n) => count(n, "book"),
    ),
    award("Most time reading", readers, (r) => Math.round(r.recap.minutes), shortDuration),
    award(
      "Fastest reader",
      readers,
      // Time with the pages only: listening runs at the narrator's pace.
      ({ recap: { speed } }) =>
        speed.reading.minutes >= MIN_COMPARED_MINUTES && speed.reading.pagesPerHour != null
          ? Math.round(speed.reading.pagesPerHour * 10) / 10
          : null,
      (n) => `${n.toFixed(1)} pages/hour`,
    ),
    award(
      "Longest streak",
      readers,
      (r) => r.recap.bestStreak,
      (n) => count(n, "day"),
    ),
    award(
      "Longest book finished",
      readers,
      (r) => Number(longestBook(r)?.page_count) || null,
      (n, winner) => `${longestBook(winner)?.title || "Untitled"}, ${count(n, "page")}`,
    ),
    award("Early bird", readers, clockShare("morning"), (n) => `${n}% of reading in the morning`),
    award("Night owl", readers, clockShare("night"), (n) => `${n}% of reading at night`),
    award(
      "Most genres explored",
      readers,
      (r) => genreTally(finishedBooks(r)).size,
      (n) => count(n, "genre"),
    ),
    award("Most generous rater", readers, averageRating, stars),
    award("Toughest rater", readers, averageRating, stars, true),
  ].filter((x): x is CircleAward => x != null);
}

/** Everything both readers have finished, in any year, matched by title and author. */
function sharedBooks(me: Reader, friend: Reader) {
  const finished = (r: Reader) =>
    r.books.filter((b) => readingPasses(b).some((p) => p.status === "finished"));
  const theirs = new Map(finished(friend).map((b) => [comparableBookKey(b), b]));
  const seen = new Set<string>();
  return finished(me).flatMap((mine) => {
    const key = comparableBookKey(mine);
    const other = key ? theirs.get(key) : undefined;
    if (!key || !other || seen.has(key)) return [];
    seen.add(key);
    const a = ratingOf(mine),
      b = ratingOf(other);
    return [
      { book: mine, mine: a, theirs: b, gap: a != null && b != null ? Math.abs(a - b) : null },
    ];
  });
}

type Shared = ReturnType<typeof sharedBooks>[number];

/** Up to three shared books: the closest ratings, the furthest apart, then others. */
function shownBooks(shared: Shared[]): SharedBook[] {
  const rated = shared.filter((x) => x.gap != null);
  const score = (x: Shared) => (x.mine ?? 0) + (x.theirs ?? 0);
  const title = (x: Shared) => String(x.book.title ?? "");
  // Of equal gaps, the book they both loved more is the better story.
  const agreed = [...rated].sort(
    (a, b) => a.gap! - b.gap! || score(b) - score(a) || title(a).localeCompare(title(b)),
  )[0];
  const apart = [...rated].sort((a, b) => b.gap! - a.gap! || title(a).localeCompare(title(b)))[0];
  const picks: [Shared, string | null][] = [];
  if (agreed && agreed.gap! <= AGREE_WITHIN) picks.push([agreed, "Agreed most"]);
  if (apart && apart.gap! >= 1) picks.push([apart, "Agreed least"]);
  for (const x of [...shared].sort(
    (a, b) => score(b) - score(a) || title(a).localeCompare(title(b)),
  ))
    if (picks.length < 3 && !picks.some(([p]) => p === x)) picks.push([x, null]);
  return picks.map(([x, label]) => ({
    title: x.book.title || "Untitled",
    author: x.book.author ?? null,
    cover_url: x.book.cover_url ?? null,
    mine: x.mine,
    theirs: x.theirs,
    label,
  }));
}

function sideBySide(me: Reader, friend: Reader) {
  const weekday = ({ recap }: Reader) => {
    const minutes = new Map<string, number>();
    for (const [date, n] of recap.byDay) {
      const day = WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()];
      minutes.set(day, (minutes.get(day) ?? 0) + n);
    }
    const top = largest(minutes);
    return top && `${{ Tue: "Tues", Wed: "Wednes", Thu: "Thurs", Sat: "Satur" }[top] ?? top}day`;
  };
  const rows: [string, (r: Reader) => string | null][] = [
    ["Books finished", (r) => nf(r.recap.finished.length)],
    ["Reading time", (r) => (r.recap.minutes > 0 ? shortDuration(r.recap.minutes) : null)],
    ["Pages", (r) => (r.recap.pages > 0 ? nf(r.recap.pages) : null)],
    ["Top genre", (r) => largest(genreTally(finishedBooks(r)))],
    ["Favorite day", weekday],
    ["Favorite time", (r) => r.recap.topClock?.label ?? null],
    [
      "Average rating",
      (r) => (r.recap.averageRating != null ? `${r.recap.averageRating.toFixed(2)} stars` : null),
    ],
  ];
  return rows.flatMap(([label, of]) => {
    const mine = of(me),
      theirs = of(friend);
    return mine && theirs ? [{ label, mine, theirs }] : [];
  });
}

/** The friend with the most ratings in common, then the most shared books, then the most reading. */
function match(me: Reader, friends: Reader[]): ReplayCircle["match"] {
  const [best] = friends
    .map((friend) => {
      const shared = sharedBooks(me, friend);
      const rated = shared.filter((x) => x.gap != null);
      return { friend, shared, rated, agreed: rated.filter((x) => x.gap! <= AGREE_WITHIN).length };
    })
    .sort(
      (a, b) =>
        b.agreed - a.agreed ||
        b.shared.length - a.shared.length ||
        b.friend.recap.minutes - a.friend.recap.minutes ||
        a.friend.name.localeCompare(b.friend.name),
    );
  if (!best) return null;
  return {
    name: best.friend.name,
    shared: best.shared.length,
    rated: best.rated.length,
    agreed: best.agreed,
    books: shownBooks(best.shared),
    rows: sideBySide(me, best.friend),
  };
}

/** The friend cards' numbers; null when the reader or all their friends have nothing in the year. */
export function replayCircle({
  me,
  friends,
  profiles,
  books,
  sessions,
  year,
  today,
}: {
  me: string;
  /** Accepted friends only. */
  friends: { id: string; name: string }[];
  profiles: ProfileInput[];
  books: BookInput[];
  sessions: SessionInput[];
  year: number;
  today: IsoDate;
}): ReplayCircle | null {
  const period = replayYearPeriod(year, today);
  const readers = [{ id: me, name: "You" }, ...friends].flatMap(({ id, name }): Reader[] => {
    const own = books.filter((b) => b.user_id === id);
    const recap = buildReadingReplay({
      books: own,
      sessions: sessions.filter((s) => s.user_id === id),
      trackingStart: profileTrackingStart(profiles.find((p) => p.id === id)),
      today,
      period,
    });
    return recap.hasAnyData ? [{ id, name, recap, books: own }] : [];
  });
  const [mine, ...others] = readers;
  if (!mine || mine.id !== me || !others.length) return null;
  return {
    friends: others.map((r) => r.name),
    readers: [mine, ...others.toSorted((a, b) => a.name.localeCompare(b.name))].map(readerRow),
    awards: awards(readers),
    match: match(mine, others),
  };
}
