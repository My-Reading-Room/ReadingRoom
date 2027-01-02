// Wording and numbers for the Today page. Pure, so every situation is tested;
// the calculations come from reading-metrics / insights-period, never guesses.
import type { FeedEventKind } from "./friend-feed";
import { addDays, combinedPageTotals, datesBetween, periodSpec } from "./insights-period";
import type { TimeOfDayId } from "./reading-habits";
import { readingSpeedStats } from "./reading-metrics";
import { sessionsInReportingPeriod } from "./tracking-start";
import type { IsoDate, SessionInput } from "./types";

type TodayBook = {
  id: string;
  title: string;
  status: string;
  page_count?: number | null;
  current_page?: number | null;
  shelf_order?: number | null;
};

const ONES = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

/** 30 → "thirty", 45 → "forty-five"; 100 and over stay as digits. */
export function numberInWords(n: number): string {
  const whole = Math.round(n);
  if (whole < 0 || whole >= 100) return String(whole);
  if (whole < 20) return ONES[whole];
  const rest = whole % 10;
  return TENS[Math.floor(whole / 10)] + (rest ? `-${ONES[rest]}` : "");
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Books being read, most recently logged first (then shelf order): the first
 * is the one Today offers, the second is "Also open".
 */
export function currentBooks<B extends TodayBook>(books: B[], sessions: SessionInput[]): B[] {
  const lastLogged = new Map<string, string>();
  for (const s of sessions) {
    const id = s.user_book_id as string;
    const date = String(s.session_date ?? "");
    if (date > (lastLogged.get(id) ?? "")) lastLogged.set(id, date);
  }
  return books
    .filter((b) => b.status === "reading")
    .sort(
      (a, b) =>
        (lastLogged.get(b.id) ?? "").localeCompare(lastLogged.get(a.id) ?? "") ||
        (a.shelf_order || 0) - (b.shelf_order || 0) ||
        a.title.localeCompare(b.title),
    );
}

// Times of day are the five Insights uses (timeBucket in reading-habits.ts).
const WHEN: Record<TimeOfDayId, string> = {
  morning: " this morning?",
  midday: " today?",
  afternoon: " this afternoon?",
  evening: " this evening?",
  night: " tonight?",
};

/** What the scene beside the headline shows once the goal is met. */
export const GOAL_MET_NOTE: Record<TimeOfDayId, string> = {
  morning: "Mug’s empty. Goal met!",
  midday: "Sun’s up. Goal met!",
  afternoon: "In full bloom. Goal met!",
  evening: "Sun’s down. Goal met!",
  night: "Candle’s out. Sleep well.",
};

/** The headline, split so the page can set the book title in italics. */
export type Headline =
  | { kind: "met"; text: string }
  | { kind: "nothing" | "partial"; before: string; title: string; after: string }
  | { kind: "none"; text: string };

export function todayHeadline({
  minutesToday,
  target,
  bookTitle,
  part,
}: {
  minutesToday: number;
  target: number;
  bookTitle: string | null;
  part: TimeOfDayId;
}): Headline {
  if (minutesToday >= target) {
    return { kind: "met", text: `You made today’s ${numberInWords(target)} minutes.` };
  }
  if (!bookTitle) return { kind: "none", text: "What will you read next?" };
  if (minutesToday <= 0) {
    return {
      kind: "nothing",
      before: `${capital(numberInWords(target))} minutes with `,
      title: bookTitle,
      after: WHEN[part],
    };
  }
  const left = target - minutesToday;
  return {
    kind: "partial",
    before: `${capital(numberInWords(left))} more ${left === 1 ? "minute" : "minutes"} with `,
    title: bookTitle,
    after: WHEN[part],
  };
}

/**
 * Hours left at the reader's measured pace for this book. Null (and the line
 * hidden) without a page count or without measured speed: the app never guesses.
 */
export function hoursLeft(book: TodayBook, sessions: SessionInput[]): number | null {
  const total = Number(book.page_count) || 0;
  const left = total - (Number(book.current_page) || 0);
  if (total <= 0 || left <= 0) return null;
  const { pagesPerHour } = readingSpeedStats(sessions, { bookId: book.id });
  if (!pagesPerHour || pagesPerHour <= 0) return null;
  return left / pagesPerHour;
}

/** "About 12 hours left at your pace"; under an hour reads in minutes. */
export function hoursLeftText(hours: number): string {
  if (hours < 1) {
    const minutes = Math.max(1, Math.round(hours * 60));
    return `About ${minutes} ${minutes === 1 ? "minute" : "minutes"} left at your pace`;
  }
  const rounded = Math.round(hours);
  return `About ${rounded} ${rounded === 1 ? "hour" : "hours"} left at your pace`;
}

export type WeekDay = {
  date: IsoDate;
  label: string;
  isToday: boolean;
  future: boolean;
  minutes: number;
  segments: { bookId: string; minutes: number }[];
};

/**
 * This Sunday–Saturday week, minutes per day stacked by book (most-read book
 * at the bottom), honouring the tracking start like Insights does.
 */
export function weekStack(
  sessions: SessionInput[],
  today: IsoDate,
  trackingStart: IsoDate | null,
): { days: WeekDay[]; bookOrder: string[]; minutes: number; pages: number } {
  const spec = periodSpec("week", today, Number(today.slice(0, 4)));
  const rows = sessionsInReportingPeriod(sessions, {
    periodStart: spec.start,
    periodEnd: spec.end,
    today,
    trackingStart,
  });
  const byBook = new Map<string, number>();
  for (const s of rows) {
    const m = Number(s.duration_minutes);
    if (Number.isFinite(m) && m > 0) {
      byBook.set(s.user_book_id as string, (byBook.get(s.user_book_id as string) ?? 0) + m);
    }
  }
  const bookOrder = [...byBook.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  const days = datesBetween(spec.start, spec.end).map((date) => {
    const perBook = new Map<string, number>();
    for (const s of rows) {
      const m = Number(s.duration_minutes);
      if (s.session_date !== date || !Number.isFinite(m) || m <= 0) continue;
      perBook.set(s.user_book_id as string, (perBook.get(s.user_book_id as string) ?? 0) + m);
    }
    const segments = bookOrder
      .filter((id) => perBook.has(id))
      .map((bookId) => ({ bookId, minutes: perBook.get(bookId)! }));
    return {
      date,
      label: new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
        timeZone: "UTC",
        weekday: "short",
      }),
      isToday: date === today,
      future: date > today,
      minutes: segments.reduce((sum, s) => sum + s.minutes, 0),
      segments,
    };
  });
  return {
    days,
    bookOrder,
    minutes: days.reduce((sum, d) => sum + d.minutes, 0),
    pages: combinedPageTotals(rows).combined,
  };
}

/** "2h 58m", "45m", "0m". */
export function shortDuration(minutes: number): string {
  const m = Math.round(minutes);
  const h = Math.floor(m / 60);
  return h ? `${h}h ${String(m % 60).padStart(2, "0")}m` : `${m}m`;
}

/** "Four of six books this year" plus an encouraging second line. */
export function booksYearLines(done: number, goal: number): { title: string; note: string } {
  const title = `${capital(numberInWords(done))} of ${numberInWords(goal)} ${goal === 1 ? "book" : "books"} this year`;
  const left = goal - done;
  if (left <= 0) return { title, note: "You have made your goal." };
  return {
    title,
    note: `${capital(numberInWords(left))} more and you have made your goal.`,
  };
}

export type FriendUpdate = {
  id: string;
  readerName: string;
  kind: FeedEventKind;
  title: string;
  date: IsoDate;
  rating?: number | null;
  minutes?: number;
};

/** One handwritten line about a friend's latest reading, and when it happened. */
export function friendUpdateLines(
  event: Omit<FriendUpdate, "id">,
  today: IsoDate,
): { line: string; when: string } {
  const line =
    event.kind === "finished"
      ? `${event.readerName} finished ${event.title}!`
      : event.kind === "started"
        ? `${event.readerName} started ${event.title}`
        : event.kind === "added"
          ? `${event.readerName} added ${event.title} to their shelf`
          : `${event.readerName} read ${event.title}`;
  const when =
    event.date === today
      ? "Today"
      : event.date === addDays(today, -1)
        ? "Yesterday"
        : new Date(`${event.date}T12:00:00Z`).toLocaleDateString("en-US", {
            timeZone: "UTC",
            month: "short",
            day: "numeric",
          });
  const extra =
    event.kind === "finished" && event.rating != null
      ? `, rated ${event.rating} of 5`
      : event.kind === "session" && event.minutes
        ? `, for ${shortDuration(event.minutes)}`
        : "";
  return { line, when: when + extra };
}
