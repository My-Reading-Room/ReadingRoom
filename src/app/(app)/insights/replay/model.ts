import type { InsightsData } from "@/data/insights";
import { buildReadingReplay, replayYearPeriod, type ReplayPeriod } from "@/lib/reading-replay";
import { replayBrief } from "@/lib/replay-brief";
import { replayHighlights } from "@/lib/replay-highlights";
import { profileTrackingStart } from "@/lib/tracking-start";
import type { IsoDate } from "@/lib/types";

/** The books goal saved for that year, or null; one year's goal never stands in for another's. */
const yearTarget = (data: InsightsData, year: number) =>
  Number(data.goals.find((g) => Number(g.year) === year)?.books_target) || null;

/** One reader's totals for a period, with the goals that applied then. */
function recapFor(data: InsightsData, today: IsoDate, period: ReplayPeriod) {
  const history = data.goals
    .filter((g) => Number(g.year) <= period.year && Number(g.daily_minutes_target) > 0)
    .sort((a, b) => Number(b.year) - Number(a.year));
  return buildReadingReplay({
    books: data.books,
    sessions: data.sessions,
    goalHistory: data.goalHistory,
    today,
    trackingStart: profileTrackingStart(data.profile),
    startingGoal:
      Number(data.profile?.tracking_start_goal_minutes) ||
      Number(history[0]?.daily_minutes_target) ||
      30,
    yearGoal: yearTarget(data, period.year),
    period,
  });
}

/** One reader's Replay for a year: the shared totals plus the year's highlights. */
export function replayModel(data: InsightsData, today: IsoDate, year: number) {
  const recap = recapFor(data, today, replayYearPeriod(year, today));
  return { ...recap, highlights: replayHighlights(recap, data.books, data.sessions) };
}

/** The short recap of a week or month on the Insights overview (a period from overviewPeriod). */
export function briefModel(data: InsightsData, today: IsoDate, period: ReplayPeriod) {
  const recap = recapFor(data, today, period);
  return { ...recap, ...replayBrief(recap, data.books, yearTarget(data, period.year)) };
}

export type Recap = ReturnType<typeof replayModel>;
export type Brief = ReturnType<typeof briefModel>;
