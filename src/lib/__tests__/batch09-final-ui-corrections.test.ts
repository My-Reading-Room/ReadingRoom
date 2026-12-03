import { describe, expect, it } from "vitest";
import { finishFromLoggedSession, suggestedCompletedStart } from "../session-completion-time";
import { exactWorkMatch, planManualEnrichment } from "../manual-book-enrichment";
import { readingPasses } from "../reading-history";
import { roundedModeShares } from "../book-mode-minutes";
import type { CatalogBook } from "../catalog";
import type { UserBook } from "../types";

describe("Batch09 completion timeline", () => {
  it("uses recorded start + minutes rather than separate finish time", () => {
    expect(finishFromLoggedSession({date:"2026-12-02",startTime:"18:10",minutes:80, timeZone:"America/Los_Angeles"}))
      .toEqual({date:"2026-12-02",time:"19:30"});
  });
  it("rolls across midnight for a known local start", () => {
    expect(finishFromLoggedSession({date:"2026-12-01",startTime:"23:20",minutes:70, timeZone:"America/Los_Angeles"}))
      .toEqual({date:"2026-12-02",time:"00:30"});
  });
  it("does not invent a time for backdated date-only sessions", () => {
    expect(finishFromLoggedSession({date:"2026-11-01",startTime:null,minutes:45})).toBeNull();
    expect(suggestedCompletedStart({date:"2026-11-01",today:"2026-12-02",minutes:45})).toBe("");
  });
  it("does not infer ambiguous DST finish times", () => {
    expect(finishFromLoggedSession({date:"2026-11-01",startTime:"01:30",minutes:90,timeZone:"America/Los_Angeles"})).toBeNull();
  });
  it("retains calculated provenance in reading passes", () => {
    const book = {status:"finished",read_history:[{number:1,status:"finished",started_on:"2026-11-01",finished_on:"2026-12-02",finished_local_time:"19:30",finished_time_zone:"America/Los_Angeles",finished_time_source:"calculated"}] } as unknown as UserBook;
    expect(readingPasses(book)[0].finished_time_source).toBe("calculated");
  });
});

describe("Batch09 safe manual metadata matching", () => {
  const book = {title:"Dune (Dune #1)",author:"Frank Herbert",isbn:null,genres:[],series_name:null,
    series_number:null,series_total:null,series_total_source:null,series_source_url:null} as unknown as UserBook;
  const exact = {title:"Dune",author:"Frank Herbert",genres:["Science Fiction"],source:"openlibrary"} as CatalogBook;
  it("fills genres only after an exact title/author match when no ISBN is present", () => {
    expect(planManualEnrichment(book,null,null,[exact]).changes.genres).toEqual(["Science Fiction"]);
    expect(exactWorkMatch(book,[exact])).not.toBeNull();
  });
  it("rejects title-only and conflicting matches", () => {
    expect(exactWorkMatch(book,[{...exact,author:"Someone Else"}])).toBeNull();
    expect(exactWorkMatch(book,[exact,{...exact,genres:["Fantasy"]}])).toBeNull();
  });
  it("does not change owner-entered values", () => {
    const customized = {...book,genres:["Fantasy"]};
    expect(planManualEnrichment(customized,null,null,[exact]).changes.genres).toBeUndefined();
  });
});

describe("Batch09 library-card mode percentages", () => {
  it("sums to 100 without allocating combined sessions twice", () => {
    const shares = roundedModeShares({reading:10,audiobook:10,read_listen:10});
    expect(Object.values(shares).reduce((a,b) => a+b,0)).toBe(100);
    expect(shares).toEqual({reading:34,audiobook:33,read_listen:33});
  });
});
