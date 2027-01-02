// Group reading seasons: a points race over one or more calendar months.
// The database decides who may see a season and returns each player's sessions
// and finishes (reading_season_data); every point is worked out here, as lines
// that say what it was for, so a total is always the sum of its lines.

import { addDays } from "./insights-period";
import type { IsoDate } from "./types";

export const SEASON_LENGTHS = [1, 2, 3, 6] as const;
/** A month locks this many days after it ends; later edits don't change its points. */
export const LOCK_DAYS = 3;

/** The scoring rules. Points are per page, per minute or flat. */
export const SCORING = {
  readingPage: 0.1,
  audiobookMinute: 0.05,
  readListenPage: 0.05,
  finish: 3,
  finishPer100Pages: 1.5,
  /** First day of a streak; each later day adds this much more, up to the cap. */
  streakStep: 0.5,
  streakCap: 1,
  perfectMonth: 10,
  powerSession: 1,
  powerSessionMinutes: 60,
  groupPick: 5,
} as const;

export const REASONS = {
  reading: "Reading",
  audiobook: "Audiobooks",
  read_listen: "Reading and listening",
  finish: "Finished books",
  pick: "Group pick",
  power: "Power sessions",
  streak: "Daily streak",
  perfect: "Perfect month",
} as const;
export type Reason = keyof typeof REASONS;

/** A player's session or finished book, as reading_season_data() returns it. */
export type SeasonEntry = {
  user_id: string;
  kind: "session" | "finish";
  on_date: IsoDate;
  title: string | null;
  minutes: number | null;
  /** Session: pages read (or estimated from a percentage). Finish: the book's page count. */
  pages: number | null;
  activity_mode: string | null;
  is_pick: boolean;
};

export type ScoreLine = { date: IsoDate; reason: Reason; points: number; detail: string };
export type PlayerScore = {
  userId: string;
  points: number;
  /** Newest first. */
  lines: ScoreLine[];
  byReason: { reason: Reason; points: number; count: number }[];
};

const round = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const nextMonth = (month: IsoDate): IsoDate => addMonths(month, 1);

/** The first day of the month `count` months after this first-of-month date. */
export function addMonths(month: IsoDate, count: number): IsoDate {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + count, 1)).toISOString().slice(0, 10);
}
export const monthOf = (date: IsoDate): IsoDate => `${date.slice(0, 7)}-01`;

export type SeasonDates = { start_month: IsoDate; months: number; ended_on: IsoDate | null };

/** Every month of a season, as first-of-month dates. */
export const seasonMonths = (s: SeasonDates): IsoDate[] =>
  Array.from({ length: s.months }, (_, i) => addMonths(s.start_month, i));

/** The last day that counts: the end of its last month, or the day the owner ended it. */
export function seasonLastDay(s: SeasonDates): IsoDate {
  const last = addDays(addMonths(s.start_month, s.months), -1);
  return s.ended_on && s.ended_on < last ? s.ended_on : last;
}

export type SeasonPhase = "upcoming" | "running" | "settling" | "final";

/** Settling is the few days after the end when late logs still count. */
export function seasonPhase(s: SeasonDates, today: IsoDate): SeasonPhase {
  const last = seasonLastDay(s);
  if (today < s.start_month) return "upcoming";
  if (today <= last) return "running";
  return today <= addDays(addDays(nextMonth(monthOf(last)), -1), LOCK_DAYS) ? "settling" : "final";
}

const plural = (n: number, one: string) =>
  `${n.toLocaleString("en-US")} ${one}${n === 1 ? "" : "s"}`;

/** Points for one session: its pages or minutes, and a bonus for a long one. */
function sessionLines(e: SeasonEntry): ScoreLine[] {
  const minutes = Math.max(0, Number(e.minutes) || 0);
  const pages = Math.max(0, Number(e.pages) || 0);
  const title = e.title || "Untitled book";
  const line = (reason: Reason, points: number, detail: string) => ({
    date: e.on_date,
    reason,
    points: round(points),
    detail,
  });
  const lines: ScoreLine[] = [];
  // Reading and listening together scores its pages only, without the long-session bonus.
  if (e.activity_mode === "read_listen") {
    if (pages)
      lines.push(
        line("read_listen", pages * SCORING.readListenPage, `${plural(pages, "page")} of ${title}`),
      );
    return lines;
  }
  if (e.activity_mode === "audiobook") {
    if (minutes)
      lines.push(
        line(
          "audiobook",
          minutes * SCORING.audiobookMinute,
          `${plural(minutes, "minute")} of ${title}`,
        ),
      );
  } else if (pages) {
    lines.push(
      line("reading", pages * SCORING.readingPage, `${plural(pages, "page")} of ${title}`),
    );
  }
  if (minutes >= SCORING.powerSessionMinutes)
    lines.push(
      line(
        "power",
        SCORING.powerSession,
        `${plural(minutes, "minute")} in one sitting with ${title}`,
      ),
    );
  return lines;
}

/** One line per active day: 0.5 on a streak's first day, then up to the cap. */
function streakLines(days: IsoDate[]): ScoreLine[] {
  let run = 0;
  return days.map((date, i) => {
    run = i > 0 && days[i - 1] === addDays(date, -1) ? run + 1 : 1;
    return {
      date,
      reason: "streak",
      points: round(Math.min(SCORING.streakCap, run * SCORING.streakStep)),
      detail: `Day ${run} in a row`,
    };
  });
}

/** One player's points, with a line for each thing they were given for. */
export function scorePlayer(
  userId: string,
  entries: SeasonEntry[],
  season: SeasonDates,
  today: IsoDate,
): PlayerScore {
  const last = seasonLastDay(season);
  const through = today < last ? today : last;
  const mine = entries
    .filter((e) => e.user_id === userId && e.on_date >= season.start_month && e.on_date <= through)
    .sort((a, b) => a.on_date.localeCompare(b.on_date));
  const lines: ScoreLine[] = [];
  const active = new Set<IsoDate>();
  const picked = new Set<IsoDate>();
  for (const e of mine) {
    if (e.kind === "session") {
      if (Number(e.minutes) > 0) active.add(e.on_date);
      lines.push(...sessionLines(e));
      continue;
    }
    const pages = Math.max(0, Number(e.pages) || 0);
    const title = e.title || "Untitled book";
    lines.push({
      date: e.on_date,
      reason: "finish",
      points: round(SCORING.finish + (pages / 100) * SCORING.finishPer100Pages),
      detail: pages ? `${title}, ${plural(pages, "page")}` : `${title}, no page count`,
    });
    // Each month's pick counts once, however often it is reread.
    if (e.is_pick && !picked.has(monthOf(e.on_date))) {
      picked.add(monthOf(e.on_date));
      lines.push({ date: e.on_date, reason: "pick", points: SCORING.groupPick, detail: title });
    }
  }
  const days = [...active].sort();
  lines.push(...streakLines(days));
  for (const month of seasonMonths(season)) {
    const end = addDays(nextMonth(month), -1);
    const count = days.filter((d) => d >= month && d <= end).length;
    if (count === Number(end.slice(8)))
      lines.push({
        date: end,
        reason: "perfect",
        points: SCORING.perfectMonth,
        detail: `Read on all ${count} days`,
      });
  }
  const sum = (rows: ScoreLine[]) => round(rows.reduce((n, l) => n + l.points, 0));
  return {
    userId,
    points: sum(lines),
    lines: lines.sort((a, b) => b.date.localeCompare(a.date)),
    byReason: (Object.keys(REASONS) as Reason[])
      .map((reason) => {
        const rows = lines.filter((l) => l.reason === reason);
        return { reason, points: sum(rows), count: rows.length };
      })
      .filter((r) => r.count > 0),
  };
}

export type Standing = PlayerScore & { name: string; avatar: string | null; rank: number };

/** Everyone's scores, highest first. Equal points share a place. */
export function seasonStandings(
  players: { id: string; name: string; avatar: string | null }[],
  entries: SeasonEntry[],
  season: SeasonDates,
  today: IsoDate,
): Standing[] {
  const scored = players
    .map((p) => ({ ...scorePlayer(p.id, entries, season, today), name: p.name, avatar: p.avatar }))
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
  return scored.map((s) => ({ ...s, rank: 1 + scored.filter((o) => o.points > s.points).length }));
}

/** 12 → "12", 7.5 → "7.5", 1204.25 → "1,204.25". */
export const pointsText = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

/** "January 2027", "January to March 2027" or "December 2026 to January 2027". */
export function seasonName(s: Pick<SeasonDates, "start_month" | "months">): string {
  const part = (month: IsoDate, year: boolean) =>
    new Date(`${month}T12:00:00Z`).toLocaleDateString("en-US", {
      timeZone: "UTC",
      month: "long",
      ...(year ? { year: "numeric" } : {}),
    });
  const last = addMonths(s.start_month, s.months - 1);
  if (s.months === 1) return part(last, true);
  return `${part(s.start_month, last.slice(0, 4) !== s.start_month.slice(0, 4))} to ${part(last, true)}`;
}
