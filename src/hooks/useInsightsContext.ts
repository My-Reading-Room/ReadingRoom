"use client";

import { useMemo } from "react";

import type { InsightsContext, Metric, ModeFilter } from "@/app/(app)/insights/context";
import type { InsightsData } from "@/data/insights";
import {
  dailyGoalForYear,
  modeOf,
  periodGroups,
  periodSpec,
  type InsightPeriod,
} from "@/lib/insights-period";
import { dailyGoalTargetAt } from "@/lib/reading-metrics";
import {
  anchoredGoalHistory,
  profileTrackingStart,
  sessionsInReportingPeriod,
} from "@/lib/tracking-start";
import type { IsoDate } from "@/lib/types";

type Filters = {
  period: InsightPeriod;
  /** A day in the week or month to show (see periodAnchor). */
  anchor: IsoDate;
  year: number;
  book: string;
  mode: ModeFilter;
  metric: Metric;
};

/**
 * The shared object every Insights chart reads (`ctx`), built once per filter
 * change. Moved out of InsightsView so each Insights section page uses the
 * same calculations.
 */
export function useInsightsContext(
  data: InsightsData,
  today: IsoDate,
  { period, anchor, year, book, mode, metric }: Filters,
  openDrill: InsightsContext["openDrill"],
): InsightsContext {
  return useMemo<InsightsContext>(() => {
    const trackingStart = profileTrackingStart(data.profile);
    const goalHistory = anchoredGoalHistory(
      data.goalHistory,
      trackingStart,
      data.profile?.tracking_start_goal_minutes,
    );
    const goalForYear = (y: number) => dailyGoalForYear(data.goals, y);
    const spec = periodSpec(period, anchor, year);
    const filtered = data.sessions.filter(
      (s) => (mode === "all" || modeOf(s) === mode) && (book === "all" || s.user_book_id === book),
    );
    const window = { periodStart: spec.start, periodEnd: spec.end, today, trackingStart };
    return {
      books: data.books,
      sessions: data.sessions,
      entries: sessionsInReportingPeriod(filtered, window),
      speedRows: sessionsInReportingPeriod(
        data.sessions.filter((s) => book === "all" || s.user_book_id === book),
        window,
      ),
      today,
      trackingStart,
      goalHistory,
      period,
      spec,
      groups: periodGroups(period, spec),
      bookFilter: book,
      mode,
      metric,
      targetForDate: (date) =>
        dailyGoalTargetAt(goalHistory, date, goalForYear(Number(date.slice(0, 4)))),
      dailyGoalForYear: goalForYear,
      bookById: new Map(data.books.map((b) => [b.id, b])),
      openDrill,
      editable: data.editable,
    };
  }, [data, today, period, anchor, year, book, mode, metric, openDrill]);
}
