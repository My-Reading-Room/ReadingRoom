import { describe, expect, it } from "vitest";
import { competitionDateError, competitionDateRange } from "../competition-dates";

describe("flexible event periods", () => {
  it("includes today in the current week, Sunday to Saturday", () => {
    expect(competitionDateRange("this-week", "2026-11-23")).toEqual({
      first: "2026-11-22",
      last: "2026-11-28",
    });
  });
  it("supports current, last and next calendar months", () => {
    expect(competitionDateRange("this-month", "2026-11-23")).toEqual({
      first: "2026-11-01",
      last: "2026-11-30",
    });
    expect(competitionDateRange("last-month", "2026-01-23")).toEqual({
      first: "2025-12-01",
      last: "2025-12-31",
    });
    expect(competitionDateRange("next-month", "2026-12-23")).toEqual({
      first: "2027-01-01",
      last: "2027-01-31",
    });
  });
  it("allows historical and one-day ranges while rejecting invalid spans", () => {
    expect(competitionDateError("2024-01-01", "2024-01-01")).toBeNull();
    expect(competitionDateError("2024-01-01", "2024-12-31")).toBeNull();
    expect(competitionDateError("2024-01-01", "2025-01-02")).not.toBeNull();
    expect(competitionDateError("2026-11-27", "2026-11-26")).not.toBeNull();
    expect(competitionDateError("2026-02-30", "2026-03-01")).not.toBeNull();
    expect(competitionDateError("2015-11-01", "2015-11-30", "2026-11-23")).not.toBeNull();
    expect(competitionDateError("2029-11-01", "2029-11-30", "2026-11-23")).not.toBeNull();
  });
});
