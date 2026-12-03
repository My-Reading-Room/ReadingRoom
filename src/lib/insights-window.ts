import { addDays, streaks, type PeriodSpec } from "./insights-period";
import { dailyGoalTimeSeries } from "./reading-metrics";
import type { GoalHistoryRow, IsoDate, SessionInput } from "./types";

/** Both numbers are bounded to the selected calendar period. A run that
 * crossed the period boundary starts at one; it never imports lifetime days. */
export function periodActivityStreaks(
  sessions: SessionInput[],
  spec: PeriodSpec,
  today: IsoDate,
  trackingStart: IsoDate | null,
) {
  const first = trackingStart && trackingStart > spec.start ? trackingStart : spec.start;
  const asOf = today < spec.end ? today : spec.end;
  if (asOf < first) return { current: 0, best: 0 };
  const rows = sessions.filter(
    (s) => s.session_date && s.session_date >= first && s.session_date <= asOf,
  );
  return streaks(rows, asOf, first);
}

/** Goal streaks inside the selected window. Uses the *historical target on
 * each day*, and does not treat the current incomplete day as a missed day. */
export function periodGoalStreaks(
  sessions: SessionInput[],
  {
    spec,
    today,
    trackingStart,
    goalHistory,
    targetMinutes,
  }: {
    spec: PeriodSpec;
    today: IsoDate;
    trackingStart: IsoDate | null;
    goalHistory: GoalHistoryRow[];
    targetMinutes: number;
  },
) {
  const points = dailyGoalTimeSeries(sessions, {
    today,
    activeFrom: trackingStart,
    periodStart: spec.start,
    periodEnd: spec.end,
    goalHistory,
    targetMinutes,
    groupBy: "day",
  }).filter((r) => !r.future && r.days === 1);
  let best = 0;
  let run = 0;
  let prev: IsoDate | null = null;
  for (const point of points) {
    const day = point.key as IsoDate;
    if (prev && addDays(prev, 1) !== day) run = 0;
    run = point.daysMet ? run + 1 : 0;
    best = Math.max(best, run);
    prev = day;
  }
  // If today is incomplete, yesterday's streak is still live. In a past
  // closed period, "current" means the run as of the final date of that period.
  const last = points.at(-1);
  const lastIsToday = last?.key === today;
  const current = lastIsToday && last?.daysMet === 0
    ? (() => {
        let count = 0;
        for (let i = points.length - 2; i >= 0; i--) {
          if (!points[i].daysMet) break;
          count++;
        }
        return count;
      })()
    : run;
  return { current, best };
}
