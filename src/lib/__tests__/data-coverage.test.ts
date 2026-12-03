import { expect, test } from "vitest";

import { libraryDataCoverage } from "@/lib/data-coverage";
import { insightBooks } from "@/lib/library-drilldown";
import { libraryStatistics } from "@/lib/reading-habits";
import { tbrStart } from "@/lib/tbr-transitions";

test("coverage counts each stored edition once and keeps imported passes separate from timed logs", () => {
  const books = [
    { id: "one", title: "Novel", status: "finished", finished_on: "2026-11-16" },
    {
      id: "two",
      title: "Novel",
      status: "reading",
      genres: ["Fantasy"],
      series_name: "Example",
      series_number: 1,
      read_history: [
        { number: 1, status: "finished", finished_on: "2026-11-12" },
        { number: 2, status: "reading", started_on: "2026-11-20" },
      ],
    },
    {
      id: "three",
      title: "Unknown",
      status: "finished",
      read_history: [{ number: 1, status: "finished", finished_year: 2025 }],
    },
  ];
  const sessions = [
    { user_book_id: "two", session_date: "2026-11-20", duration_minutes: 10 },
    { user_book_id: "one", session_date: "2026-11-16", duration_minutes: 0 },
  ];
  expect(libraryDataCoverage(books, sessions, "2026-11-23")).toMatchObject({
    active: 3,
    finished: 2,
    started: 1,
    datedFinishes: 1,
    timed: 1,
    genre: 1,
    series: 1,
  });
});

test("a Goodreads date copied into the TBR field remains approximate in charts and drill-downs", () => {
  const books = [
    { id: "imported", status: "tbr", tbr_added_on: "2026-11-10", goodreads_added_on: "2026-11-10" },
    { id: "saved", status: "tbr", tbr_added_on: "2026-11-12" },
  ];
  const today = "2026-11-23";
  expect(tbrStart(books[0])).toMatchObject({ source: "goodreads_added_on", approximate: true });
  expect(
    libraryStatistics(books, { today, tbrDateFilter: "saved" }).tbr.aged.map((b) => b.bookId),
  ).toEqual(["saved"]);
  expect(
    insightBooks(books, { today, kind: "tbr-age-approximate", value: "0-30" }).map((b) => b.id),
  ).toEqual(["imported"]);
});
