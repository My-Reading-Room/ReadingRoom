import type { IsoDate } from "./types";

export const HISTORY_PERIODS = ["7", "30", "90", "all"] as const;
export type HistoryPeriod = (typeof HISTORY_PERIODS)[number];

/** Use local calendar dates, never server instants, for history boundaries. */
export function historyStartDate(today: IsoDate, period: HistoryPeriod): IsoDate | null {
  if (period === "all") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today);
  if (!match) throw new Error("Expected a local ISO calendar date.");
  const start = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (start.toISOString().slice(0, 10) !== today) throw new Error("Invalid local date.");
  start.setUTCDate(start.getUTCDate() - Number(period) + 1);
  return start.toISOString().slice(0, 10);
}

export function historyPeriod(value: unknown): HistoryPeriod {
  return typeof value === "string" && (HISTORY_PERIODS as readonly string[]).includes(value)
    ? (value as HistoryPeriod)
    : "30";
}

/** Make pagination deterministic and bound the largest user-supplied page value. */
export function historyPage(value: unknown): number {
  const n = typeof value === "string" && /^\d{1,6}$/.test(value) ? Number(value) : 1;
  return Number.isSafeInteger(n) ? Math.min(Math.max(n, 1), 10000) : 1;
}
