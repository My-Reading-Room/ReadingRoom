/** A read-only social timeline computed from already-authorized accepted-friend data.
 * No event is invented from a bare year or from the current book rating alone.
 * A rating printed beside a finish is explicitly the CURRENT book rating, not
 * a claim about when the reader rated it. Never include notes or private logs.
 */
import { readingPasses } from "./reading-history";
import { isTrackingDate } from "./tracking-start";
import type { BookInput, IsoDate, ProfileInput, SessionInput } from "./types";

export type FeedEventKind = "started" | "session" | "finished";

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

const PRIORITY: Record<FeedEventKind, number> = { finished: 3, session: 2, started: 1 };

/**
 * The feed's order: newest day first; within a day, timed events (latest
 * first) before untimed; then finished, session, started; then by reader and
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
} = {}) {
  const friendIds = new Set(acceptedFriendIds.filter((id) => id !== viewerId));
  const allowed = new Set([viewerId, ...friendIds].filter(Boolean));
  const profileNames = new Map(
    profiles.filter((p) => allowed.has(p.id)).map((p) => [p.id, p.display_name || "Reader"]),
  );
  const profileAvatars = new Map(
    profiles.filter((p) => allowed.has(p.id)).map((p) => [p.id, p.avatar ?? null]),
  );
  const visibleBooks = new Map(books.filter((b) => allowed.has(b.user_id)).map((b) => [b.id, b]));
  const events: FeedEvent[] = [];
  const add = (book: BookInput, date: unknown, kind: FeedEventKind, extras: FeedExtras = {}) => {
    if (!isTrackingDate(date) || date > today) return;
    events.push({
      id: `${kind}:${book.id}:${date}:${extras.readNumber || 1}:${extras.sessionId || ""}`,
      kind,
      date,
      ownerId: book.user_id,
      isOwn: book.user_id === viewerId,
      readerName: profileNames.get(book.user_id) || "Reader",
      readerAvatar: profileAvatars.get(book.user_id) ?? null,
      bookId: book.id,
      title: book.title || "Untitled book",
      author: book.author || "",
      coverUrl: book.cover_url || "",
      bookColor: book.demo_color || "",
      ...extras,
    });
  };
  for (const book of visibleBooks.values()) {
    for (const pass of readingPasses(book)) {
      if (pass.started_on) add(book, pass.started_on, "started", { readNumber: pass.number });
      // Year-only dates have no known day; don't pretend that they do.
      if (pass.status === "finished" && pass.finished_on) {
        add(book, pass.finished_on, "finished", {
          readNumber: pass.number,
          rating: book.rating == null ? null : Number(book.rating),
        });
      }
    }
  }
  for (const session of sessions) {
    const book = visibleBooks.get(session.user_book_id);
    if (!book || book.user_id !== session.user_id) continue;
    const minutes = Number(session.duration_minutes);
    if (!Number.isFinite(minutes) || minutes <= 0) continue;
    // A recorded session start is real local time; created_at is an upload
    // timestamp and must NOT be passed off as the time reading happened.
    const raw = typeof session.start_local_time === "string" ? session.start_local_time : "";
    const match = raw.match(/^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d(?:\.\d+)?)?$/);
    const localTime = match ? `${match[1]}:${match[2]}` : null;
    add(book, session.session_date, "session", {
      minutes,
      mode: session.activity_mode || "reading",
      localTime,
      readNumber: Number(session.read_number) || 1,
      sessionId: session.id || "",
    });
  }
  events.sort((a, b) => compareFeedEvents(feedCursorOf(a), feedCursorOf(b)));
  const ofKind = ["started", "session", "finished"].includes(type);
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
    friendCount: friendIds.size,
    hasMore,
    nextCursor: hasMore ? feedCursorOf(page[page.length - 1]) : null,
  };
}
