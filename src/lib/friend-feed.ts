/** A read-only social timeline computed from already-authorized accepted-friend data.
 * No event is invented from a bare year or from the current book rating alone.
 * A rating printed beside a finish is explicitly the CURRENT book rating, not
 * a claim about when the reader rated it. Never include notes or private logs.
 */
import { readingPasses } from "./reading-history";
import { isTrackingDate } from "./tracking-start";
import type { BookInput, IsoDate, ProfileInput, SessionInput } from "./types";

export const FEED_KINDS = ["added", "started", "session", "finished"] as const;
/** "added" is a book put on the want-to-read list; the rest are reading. */
export type FeedEventKind = (typeof FEED_KINDS)[number];

/** Events per feed page ("Show older" loads the next one). */
export const FEED_PAGE = 30;

/**
 * Where a page of the feed ended: the last event's place in the sort order.
 * The next page is every event that sorts after it (see feed-cursor.ts).
 */
export type FeedCursor = {
  date: IsoDate;
  localTime: string | null;
  kind: FeedEventKind;
  ownerId: string;
  id: string;
};

const PRIORITY: Record<FeedEventKind, number> = {
  finished: 3,
  session: 2,
  started: 1,
  added: 0,
};

/**
 * The feed's order: newest day first; within a day, timed events (latest
 * first) before untimed; then finished, session, started, added (so a start sits under
 * the session that began it); then by reader and
 * event id so every event has one fixed place (the cursor relies on it).
 */
export function compareFeedEvents(a: FeedCursor, b: FeedCursor): number {
  return (
    b.date.localeCompare(a.date) ||
    Number(Boolean(b.localTime)) - Number(Boolean(a.localTime)) ||
    (b.localTime || "").localeCompare(a.localTime || "") ||
    PRIORITY[b.kind] - PRIORITY[a.kind] ||
    (a.ownerId < b.ownerId ? -1 : a.ownerId > b.ownerId ? 1 : 0) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
}

/** The cursor that continues the feed after this event. */
export function feedCursorOf(e: FeedEvent): FeedCursor {
  return {
    date: e.date,
    localTime: e.localTime ?? null,
    kind: e.kind,
    ownerId: e.ownerId ?? "",
    id: e.id,
  };
}

type FeedExtras = {
  readNumber?: number;
  sessionId?: string;
  rating?: number | null;
  minutes?: number;
  mode?: string;
  localTime?: string | null;
};

export type FeedEvent = FeedExtras & {
  id: string;
  kind: FeedEventKind;
  date: IsoDate;
  ownerId: string | null | undefined;
  isOwn: boolean;
  readerName: string;
  /** The reader's chosen animal, or null for initials. */
  readerAvatar: string | null;
  bookId: string | null | undefined;
  title: string;
  author: string;
  coverUrl: string;
  bookColor: string;
};

/** Who may appear and how they're named; events about anyone else are dropped. */
type Readers = {
  viewerId: string | null | undefined;
  allowed: Set<string | null | undefined>;
  names: Map<string | null | undefined, string>;
  avatars: Map<string | null | undefined, string | null>;
};

function readersOf(
  viewerId: string | null | undefined,
  readerIds: string[],
  profiles: ProfileInput[],
): Readers {
  const allowed = new Set([viewerId, ...readerIds].filter(Boolean));
  const visible = profiles.filter((p) => allowed.has(p.id));
  return {
    viewerId,
    allowed,
    names: new Map(visible.map((p) => [p.id, p.display_name || "Reader"])),
    avatars: new Map(visible.map((p) => [p.id, p.avatar ?? null])),
  };
}

type EventBook = Pick<
  BookInput,
  "id" | "user_id" | "title" | "author" | "cover_url" | "demo_color"
>;

/** One feed event about a book, or null when its date isn't a real day on or before today. */
function feedEvent(
  readers: Readers,
  today: IsoDate,
  book: EventBook,
  date: unknown,
  kind: FeedEventKind,
  extras: FeedExtras = {},
): FeedEvent | null {
  if (!isTrackingDate(date) || date > today) return null;
  return {
    id: `${kind}:${book.id}:${date}:${extras.readNumber || 1}:${extras.sessionId || ""}`,
    kind,
    date,
    ownerId: book.user_id,
    isOwn: book.user_id === readers.viewerId,
    readerName: readers.names.get(book.user_id) || "Reader",
    readerAvatar: readers.avatars.get(book.user_id) ?? null,
    bookId: book.id,
    title: book.title || "Untitled book",
    author: book.author || "",
    coverUrl: book.cover_url || "",
    bookColor: book.demo_color || "",
    ...extras,
  };
}

/** A database time ("19:30:00") or HH:MM as HH:MM, or null. */
function hhmm(value: unknown): string | null {
  const match =
    typeof value === "string" && value.match(/^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d(?:\.\d+)?)?$/);
  return match ? `${match[1]}:${match[2]}` : null;
}

/** When a session ended, or 23:59 if it ran past midnight (its day is the day it began). */
function endTime(start: string, minutes: number): string {
  const end = Math.min(1439, Number(start.slice(0, 2)) * 60 + Number(start.slice(3)) + minutes);
  return `${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`;
}

/** A timestamp as a date and clock time where the viewer is (localClockOf). */
export type LocalClock = (timestamp: string) => { date: IsoDate; time: string };

/**
 * The time to show for a start or finish: its known local time, else when it
 * was noted if that was the same day, else none. Never guessed.
 */
function eventTime(
  date: unknown,
  known: string | null,
  notedAt?: string | null,
  clockOf?: LocalClock,
): { localTime?: string } {
  if (known) return { localTime: known };
  const noted = notedAt && clockOf ? clockOf(notedAt) : null;
  return noted && noted.date === date ? { localTime: noted.time } : {};
}

/** A session's feed details, or null when it has no positive duration. */
function sessionExtras(session: SessionInput): FeedExtras | null {
  const minutes = Number(session.duration_minutes);
  if (!Number.isFinite(minutes) || minutes <= 0) return null;
  // A recorded session start is real local time; created_at is an upload
  // timestamp and must NOT be passed off as the time reading happened.
  return {
    minutes,
    mode: session.activity_mode || "reading",
    localTime: hhmm(session.start_local_time),
    readNumber: Number(session.read_number) || 1,
    sessionId: session.id || "",
  };
}

/** Sort, filter by kind and cursor, and cut one page. */
function pageOf(
  events: FeedEvent[],
  {
    limit,
    type,
    after,
  }: { limit: number | string; type: FeedEventKind | "all"; after: FeedCursor | null },
) {
  events.sort((a, b) => compareFeedEvents(feedCursorOf(a), feedCursorOf(b)));
  const ofKind = type !== "all";
  const filtered = events.filter(
    (e) =>
      (!ofKind || e.kind === type) && (!after || compareFeedEvents(feedCursorOf(e), after) > 0),
  );
  const cap = Math.max(1, Math.min(500, Math.floor(Number(limit) || FEED_PAGE)));
  const page = filtered.slice(0, cap);
  const hasMore = filtered.length > cap;
  return {
    events: page,
    /** Events after the cursor among those given (a page's inputs, not the whole history). */
    total: filtered.length,
    hasMore,
    nextCursor: hasMore ? feedCursorOf(page[page.length - 1]) : null,
  };
}

/**
 * The day a reader put a book on their want-to-read list, if they did it in the
 * app on that day: not a Goodreads import, and not a date filled in later.
 */
function shelvedOn(book: BookInput): IsoDate | null {
  const on = book.tbr_added_on;
  if (!on || book.goodreads_added_on || !book.created_at) return null;
  const apart = Date.parse(String(book.created_at).slice(0, 10)) - Date.parse(on);
  return Math.abs(apart) <= 86_400_000 ? on : null;
}

/**
 * The feed built from whole libraries: every visible book's passes and the
 * given sessions. Today's friend update uses it; the paged feeds use
 * feedPageFromRows() with rows from feed_events().
 */
export function friendActivityFeed({
  viewerId,
  acceptedFriendIds = [],
  profiles = [],
  books = [],
  sessions = [],
  today = "9999-12-31",
  limit = FEED_PAGE,
  type = "all",
  after = null,
  clockOf,
}: {
  viewerId?: string | null;
  /** Readers with an accepted friendship with the viewer (my_friendships). */
  acceptedFriendIds?: string[];
  profiles?: ProfileInput[];
  books?: BookInput[];
  sessions?: SessionInput[];
  today?: IsoDate;
  limit?: number | string;
  type?: FeedEventKind | "all";
  /** Only events after this one (the previous page's last); null for the first page. */
  after?: FeedCursor | null;
  /** Turns created_at into the viewer's clock, for books added to a shelf. */
  clockOf?: LocalClock;
} = {}) {
  const friendIds = new Set(acceptedFriendIds.filter((id) => id !== viewerId));
  const readers = readersOf(viewerId, [...friendIds], profiles);
  const visibleBooks = new Map(
    books.filter((b) => readers.allowed.has(b.user_id)).map((b) => [b.id, b]),
  );
  const events: FeedEvent[] = [];
  const add = (e: FeedEvent | null) => e && events.push(e);
  // Each pass's first start and last end among a day's timed sessions, as feed_events() does.
  const days = new Map<string, { first: string; last: string }>();
  const dayKey = (bookId: unknown, date: unknown, pass: number) => `${bookId}|${date}|${pass}`;
  for (const session of sessions) {
    const extras = sessionExtras(session);
    if (!extras?.localTime) continue;
    const key = dayKey(session.user_book_id, session.session_date, extras.readNumber!);
    const first = extras.localTime;
    const last = endTime(first, extras.minutes!);
    const seen = days.get(key);
    days.set(key, {
      first: seen && seen.first < first ? seen.first : first,
      last: seen && seen.last > last ? seen.last : last,
    });
  }
  for (const book of visibleBooks.values()) {
    const added = shelvedOn(book);
    if (added)
      add(
        feedEvent(
          readers,
          today,
          book,
          added,
          "added",
          eventTime(added, null, book.created_at, clockOf),
        ),
      );
    for (const pass of readingPasses(book)) {
      if (pass.started_on)
        add(
          feedEvent(readers, today, book, pass.started_on, "started", {
            readNumber: pass.number,
            ...eventTime(
              pass.started_on,
              days.get(dayKey(book.id, pass.started_on, pass.number))?.first ?? null,
            ),
          }),
        );
      // Year-only dates have no known day; don't pretend that they do.
      if (pass.status === "finished" && pass.finished_on) {
        add(
          feedEvent(readers, today, book, pass.finished_on, "finished", {
            readNumber: pass.number,
            rating: book.rating == null ? null : Number(book.rating),
            ...eventTime(
              pass.finished_on,
              pass.finished_local_time ??
                days.get(dayKey(book.id, pass.finished_on, pass.number))?.last ??
                null,
            ),
          }),
        );
      }
    }
  }
  for (const session of sessions) {
    const book = visibleBooks.get(session.user_book_id);
    if (!book || book.user_id !== session.user_id) continue;
    const extras = sessionExtras(session);
    if (extras) add(feedEvent(readers, today, book, session.session_date, "session", extras));
  }
  return { ...pageOf(events, { limit, type, after }), friendCount: friendIds.size };
}

/** One row of feed_events(): a session, a start, a finish or a shelved book, with its book's details. */
export type FeedRow = {
  kind: string;
  event_date: string;
  local_time: string | null;
  user_id: string;
  user_book_id: string;
  session_id: string | null;
  read_number: number | null;
  duration_minutes: number | null;
  activity_mode: string | null;
  title: string | null;
  author: string | null;
  cover_url: string | null;
  rating: number | null;
  /** When a start or finish was marked, or a book added, for those without a local time. */
  noted_at?: string | null;
};

/**
 * One feed page from feed_events() rows (the cursor's day plus the next few
 * older days). Same events, order and paging as friendActivityFeed() over the
 * whole libraries; tests check that.
 */
export function feedPageFromRows({
  rows,
  viewerId,
  readerIds,
  profiles,
  today,
  limit = FEED_PAGE,
  type = "all",
  after = null,
  clockOf,
}: {
  rows: FeedRow[];
  viewerId: string;
  /** Everyone the feed is about (you and friends, or a group's members). */
  readerIds: string[];
  profiles: ProfileInput[];
  today: IsoDate;
  limit?: number;
  type?: FeedEventKind | "all";
  after?: FeedCursor | null;
  /** Turns noted_at into the viewer's clock; without it those events have no time. */
  clockOf?: LocalClock;
}) {
  const readers = readersOf(viewerId, readerIds, profiles);
  const events: FeedEvent[] = [];
  for (const row of rows) {
    if (!readers.allowed.has(row.user_id)) continue;
    const book = {
      id: row.user_book_id,
      user_id: row.user_id,
      title: row.title,
      author: row.author,
      cover_url: row.cover_url,
    };
    const time = eventTime(row.event_date, hhmm(row.local_time), row.noted_at, clockOf);
    const extras =
      row.kind === "session"
        ? sessionExtras({
            id: row.session_id,
            duration_minutes: row.duration_minutes,
            activity_mode: row.activity_mode,
            start_local_time: row.local_time,
            read_number: row.read_number,
          })
        : row.kind === "finished"
          ? {
              readNumber: row.read_number ?? 1,
              rating: row.rating == null ? null : Number(row.rating),
              ...time,
            }
          : row.kind === "started"
            ? { readNumber: row.read_number ?? 1, ...time }
            : row.kind === "added"
              ? time
              : null;
    const e =
      extras && feedEvent(readers, today, book, row.event_date, row.kind as FeedEventKind, extras);
    if (e) events.push(e);
  }
  return pageOf(events, { limit, type, after });
}
