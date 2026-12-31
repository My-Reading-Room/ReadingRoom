/** A read-only social timeline computed from already-authorized accepted-friend data.
 * No event is invented from a bare year or from the current book rating alone.
 * A rating printed beside a finish is explicitly the CURRENT book rating, not
 * a claim about when the reader rated it. Never include notes or private logs.
 */
import { readingPasses } from "./reading-history";
import { isTrackingDate } from "./tracking-start";
import type { BookInput, IsoDate, ProfileInput, SessionInput } from "./types";

export type FeedEventKind = "started" | "session" | "finished";

/** Events per "Show older" step, and the most one feed shows until it pages by cursor (#87). */
export const FEED_PAGE = 30;
export const FEED_MAX = 500;

/** A ?limit= value as a feed length: FEED_PAGE to FEED_MAX, FEED_PAGE when missing or invalid. */
export function feedLimit(value: unknown): number {
  const n = Math.floor(Number(value)) || FEED_PAGE;
  return Math.min(FEED_MAX, Math.max(FEED_PAGE, n));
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
  const priority: Record<FeedEventKind, number> = { finished: 3, session: 2, started: 1 };
  events.sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      Number(Boolean(b.localTime)) - Number(Boolean(a.localTime)) ||
      (b.localTime || "").localeCompare(a.localTime || "") ||
      priority[b.kind] - priority[a.kind] ||
      a.readerName.localeCompare(b.readerName) ||
      a.id.localeCompare(b.id),
  );
  const filtered = ["started", "session", "finished"].includes(type)
    ? events.filter((e) => e.kind === type)
    : events;
  const cap = Math.max(1, Math.min(FEED_MAX, Math.floor(Number(limit) || FEED_PAGE)));
  const more = filtered.length > cap;
  return {
    events: filtered.slice(0, cap),
    total: filtered.length,
    friendCount: friendIds.size,
    // Past FEED_MAX "Show older" would load the same events again, so stop and say why.
    hasMore: more && cap < FEED_MAX,
    capped: more && cap >= FEED_MAX,
  };
}
