import { describe, expect, test } from "vitest";

import { historyPage, historyPeriod, historyStartDate } from "@/lib/reading-log-history";

describe("multi-day reading history filters", () => {
  test("returns inclusive day boundaries, including leap year transitions", () => {
    expect(historyStartDate("2026-12-02", "7")).toBe("2026-11-26");
    expect(historyStartDate("2026-12-02", "30")).toBe("2026-11-03");
    expect(historyStartDate("2024-03-01", "7")).toBe("2024-02-24");
    expect(historyStartDate("2024-03-01", "90")).toBe("2023-12-03");
    expect(historyStartDate("2026-12-02", "all")).toBeNull();
  });

  test("rejects invalid date shapes rather than shifting time zones", () => {
    expect(() => historyStartDate("2026-02-30", "30")).toThrow(/Invalid local date/);
    expect(() => historyStartDate("tomorrow", "7")).toThrow(/local ISO/);
  });

  test("ignores invalid periods and bounds pagination input", () => {
    expect(historyPeriod("unlimited")).toBe("30");
    expect(historyPeriod("all")).toBe("all");
    expect(historyPage("2")).toBe(2);
    expect(historyPage("-2")).toBe(1);
    expect(historyPage("2e9")).toBe(1);
    expect(historyPage("999999")).toBe(10000);
  });
});
