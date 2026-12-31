"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";

import type { InsightPeriod } from "@/lib/insights-period";

export type InsightModeFilter = "all" | "reading" | "audiobook" | "read_listen";
export type InsightMetric = "minutes" | "pages";

const PERIODS: InsightPeriod[] = ["week", "month", "year"];
const MODES: InsightModeFilter[] = ["all", "reading", "audiobook", "read_listen"];

/**
 * Insights filters kept in the address (?period=&end=&year=&book=&mode=&metric=),
 * so they stay set when the reader moves between sections or reloads. Values
 * are checked against known options; anything else falls back to the default.
 */
export function useInsightFilters(thisYear: number) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const rawPeriod = params.get("period");
  const period = PERIODS.includes(rawPeriod as InsightPeriod)
    ? (rawPeriod as InsightPeriod)
    : "week";
  const rawYear = Number(params.get("year"));
  const year =
    Number.isInteger(rawYear) && rawYear >= thisYear - 30 && rawYear <= thisYear
      ? rawYear
      : thisYear;
  /** Last day of a past week or month; checked by periodAnchor(). */
  const end = params.get("end");
  const book = params.get("book") || "all";
  const rawMode = params.get("mode");
  const mode = MODES.includes(rawMode as InsightModeFilter)
    ? (rawMode as InsightModeFilter)
    : "all";
  const metric: InsightMetric = params.get("metric") === "pages" ? "pages" : "minutes";

  /** Change some filters; defaults are dropped from the address to keep it short. */
  const update = useCallback(
    (
      changes: Partial<
        Record<"period" | "end" | "year" | "book" | "mode" | "metric", string | number>
      >,
    ) => {
      const next = new URLSearchParams(params);
      const defaults: Record<string, string> = {
        period: "week",
        end: "",
        year: String(thisYear),
        book: "all",
        mode: "all",
        metric: "minutes",
      };
      for (const [key, value] of Object.entries(changes)) {
        const text = String(value);
        if (text === defaults[key]) next.delete(key);
        else next.set(key, text);
      }
      const query = next.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [params, pathname, router, thisYear],
  );

  return { period, end, year, book, mode, metric, update, query: params.toString() };
}
