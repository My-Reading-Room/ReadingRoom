import { addDays, periodSpec, sessionPageProgress } from "./insights-period";
import { currentReadNumber, readingPasses } from "./reading-history";
import { readingSpeedStats } from "./reading-metrics";
import type { BookInput, SessionInput } from "./types";

export function datedCompletions(books: BookInput[], start: string, end: string) {
  return books.flatMap((book) =>
    readingPasses(book).flatMap((p) =>
      p.status === "finished" && p.finished_on && p.finished_on >= start && p.finished_on <= end
        ? [{ book, number: p.number, date: p.finished_on }]
        : [],
    ),
  );
}

export function goalProgress(
  metric: string,
  date: string,
  today: string,
  books: BookInput[],
  sessions: SessionInput[],
) {
  const period = periodSpec(metric === "books" ? "year" : "week", date, Number(date.slice(0, 4)));
  const end = period.end < today ? period.end : today;
  const rows = sessions.filter(
    (s) => s.session_date && s.session_date >= period.start && s.session_date <= end,
  );
  const progress =
    metric === "books"
      ? new Set(datedCompletions(books, period.start, end).map(({ book }) => book.id)).size
      : rows.reduce(
          (sum, s) =>
            sum +
            (metric === "minutes"
              ? Number(s.duration_minutes) || 0
              : s.activity_mode !== "audiobook"
                ? sessionPageProgress(s).combined
                : sessionPageProgress(s).estimated),
          0,
        );
  return { period, progress };
}

export function forecastBook(
  book: BookInput,
  rows: SessionInput[],
  today: string,
  minutes: number,
  mode: string,
  deadline?: string,
) {
  const pages = Number(book.page_count);
  const current = Number(book.current_page);
  const pass = currentReadNumber(book);
  const measured = rows.filter(
    (s) =>
      Number(s.read_number ?? 1) === pass &&
      (s.activity_mode || "reading") === mode &&
      (s.log_type === "pages" || s.log_type === "chapters") &&
      Number(s.pages_read) > 0 &&
      Boolean(
        s.session_date &&
        s.session_date <= today &&
        (s.log_type === "chapters" || (s.start_page != null && s.end_page != null)),
      ),
  );
  const recent = measured
    .slice()
    .sort((a, b) => String(b.session_date).localeCompare(String(a.session_date)))
    .slice(0, 12);
  if (
    book.status !== "reading" ||
    !(pages > 0 && current >= 0 && current < pages) ||
    !Number.isFinite(minutes) ||
    minutes <= 0 ||
    recent.length < 3 ||
    new Set(recent.map((s) => s.session_date)).size < 3
  )
    return null;
  const rate = readingSpeedStats(recent).pagesPerHour;
  if (!rate) return null;
  const speeds = recent
    .map((s) => (Number(s.pages_read) * 60) / Number(s.duration_minutes))
    .filter((n) => Number.isFinite(n) && n > 0)
    .sort((a, b) => a - b);
  if (speeds.length < 3) return null;
  const remaining = pages - current;
  const faster = speeds[Math.ceil((speeds.length - 1) * 0.75)];
  const slower = speeds[Math.floor((speeds.length - 1) * 0.25)];
  const days = (speed: number) =>
    Math.min(3650, Math.max(1, Math.ceil((remaining * 60) / (speed * minutes))));
  const available = deadline ? (Date.parse(deadline) - Date.parse(today)) / 86_400_000 + 1 : 0;
  return {
    earliest: addDays(today, days(faster) - 1),
    latest: addDays(today, days(slower) - 1),
    measuredSessions: speeds.length,
    requiredMinutes: available > 0 ? Math.ceil((remaining * 60) / rate / available) : null,
    requiredPages: available > 0 ? Math.ceil(remaining / available) : null,
  };
}

export function readingHighlights(rows: SessionInput[]) {
  const timed = rows.filter((s) => s.session_date && Number(s.duration_minutes) > 0);
  const minutes = (s: SessionInput) => Number(s.duration_minutes);
  const longest = timed
    .slice()
    .sort(
      (a, b) =>
        minutes(b) - minutes(a) ||
        String(a.session_date).localeCompare(String(b.session_date)) ||
        String(a.id).localeCompare(String(b.id)),
    )[0];
  const days = new Map<
    string,
    { date: string; minutes: number; sessions: number; books: Set<string> }
  >();
  for (const s of timed) {
    const date = s.session_date!;
    const day = days.get(date) ?? { date, minutes: 0, sessions: 0, books: new Set<string>() };
    day.minutes += minutes(s);
    day.sessions++;
    if (s.user_book_id) day.books.add(s.user_book_id);
    days.set(date, day);
  }
  const day = [...days.values()].sort(
    (a, b) => b.minutes - a.minutes || a.date.localeCompare(b.date),
  )[0];
  const known = timed.filter((s) => /^\d{2}:\d{2}/.test(s.start_local_time ?? ""));
  const nights = known.filter((s) => Number(s.start_local_time?.slice(0, 2)) >= 21).length;
  const total = timed.reduce((n, s) => n + minutes(s), 0);
  const weekend = timed
    .filter((s) => [0, 6].includes(new Date(s.session_date + "T00:00Z").getUTCDay()))
    .reduce((n, s) => n + minutes(s), 0);
  const audio = timed
    .filter((s) => s.activity_mode === "audiobook")
    .reduce((n, s) => n + minutes(s), 0);
  const badge =
    timed.length < 5
      ? null
      : known.length >= 5 && known.length / timed.length >= 0.6 && nights / known.length >= 0.5
        ? {
            name: "Night Owl",
            evidence: `${nights} of ${known.length} timed starts were at or after 9 pm`,
          }
        : weekend / total >= 0.6
          ? {
              name: "Weekend Warrior",
              evidence: `${Math.round((weekend / total) * 100)}% of logged minutes fell on weekends`,
            }
          : audio / total >= 0.6
            ? {
                name: "Audiobook Adventurer",
                evidence: `${Math.round((audio / total) * 100)}% of logged minutes were audiobook-only`,
              }
            : null;
  return { longest, day: day && { ...day, books: day.books.size }, badge };
}
