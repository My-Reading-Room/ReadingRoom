import { describe, expect, test } from "vitest";

import { historyPage, historyPeriod, historyStartDate } from "@/lib/reading-log-history";

describe("reading history filters", () => {
  test("periods count back in local calendar days, today included", () => {
    expect(historyStartDate("2026-03-01", "7")).toBe("2026-02-23");
    expect(historyStartDate("2026-12-10", "30")).toBe("2026-11-11");
    expect(historyStartDate("2026-12-10", "all")).toBeNull();
  });
  test("unknown values fall back safely", () => {
    expect(historyPeriod("365")).toBe("30");
    expect(historyPage("-1")).toBe(1);
    expect(historyPage("99999999")).toBe(1);
    expect(historyPage("999999")).toBe(10000);
  });
});
