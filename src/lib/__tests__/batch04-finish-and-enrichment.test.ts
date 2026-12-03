import { describe, expect, it } from "vitest";
import { planFinishBook, type FinishBookFields } from "../finish-book";
import { planManualEnrichment } from "../manual-book-enrichment";
import type { SessionLogPlan } from "../session-log";
import type { UserBook } from "../types";
import type { CatalogBook } from "../catalog";
import type { SeriesLookup } from "../series-catalog";

const book = {
  id: "book", title: "Dune (Dune #1)", author: "Frank Herbert",
  status: "reading", started_on: "2026-11-01", read_history: [],
  isbn: "9780441172719", genres: [], series_name: null, series_number: null,
  series_total: null, series_total_source: null, series_source_url: null,
} as unknown as UserBook;
const planned = {
  ok: true,
  session: { session_date: "2026-11-19", start_local_time: "18:10", duration_minutes: 80, read_number: 1 },
} as unknown as Extract<SessionLogPlan, { ok: true }>;
const finish: FinishBookFields = {
  finishedZone: "America/Los_Angeles",
  rating: "4.75", review: "Loved the story.", visibility: "private", spoiler: false,
};

describe("Batch04 safe finish flow", () => {
  it("finishes an active book with time and optional private quarter-star review", () => {
    const p = planFinishBook(book, [], planned, finish, "2026-12-02");
    expect(p).toMatchObject({ ok: true, rating: 4.75, publishReview: false, date: "2026-11-19", time: "19:30" });
  });
  it("publishes only when a written review exists and visibility is deliberate", () => {
    const published = planFinishBook(book, [], planned, { ...finish, visibility: "friends" }, "2026-12-02");
    expect(published).toMatchObject({ ok: true, publishReview: true });
    const empty = planFinishBook(book, [], planned, { ...finish, visibility: "friends", review: "" }, "2026-12-02");
    expect(empty).toMatchObject({ ok: true, publishReview: false, review: null });
  });
  it("leaves unknown completion times null without inventing midnight", () => {
    expect(planFinishBook(book, [], planned, { ...finish, finishedZone: "" }, "2026-12-02"))
      .toMatchObject({ ok: true, time: null, zone: null });
  });
  it("rejects already-finished books, stale sessions, future dates and invalid ratings", () => {
    expect(planFinishBook({ ...book, status: "finished" }, [], planned, finish, "2026-12-02").ok).toBe(false);
    expect(planFinishBook(book, [{ read_number: 1, session_date: "2026-11-21" }], planned, finish, "2026-12-02").ok).toBe(false);
    const future = { ...planned, session: { ...planned.session, session_date: "2026-12-10" } };
    expect(planFinishBook(book, [], future, finish, "2026-12-02").ok).toBe(false);
    expect(planFinishBook(book, [], planned, { ...finish, rating: "4.1" }, "2026-12-02").ok).toBe(false);
    expect(planFinishBook(book, [], planned, { ...finish, visibility: "public" }, "2026-12-02").ok).toBe(false);
  });
  it("rejects historical pass completion when rereading", () => {
    const reread = { ...book, read_history: [
      { number: 1, status: "finished", started_on: "2025-01-01", finished_on: "2025-03-01" },
      { number: 2, status: "reading", started_on: "2026-11-01" },
    ] } as unknown as UserBook;
    expect(planFinishBook(reread, [], planned, finish, "2026-12-02").ok).toBe(false);
  });
});

describe("Batch04 manual book enrichment", () => {
  const isbnEdition = { isbn: "9780441172719", source: "openlibrary", genres: ["Science Fiction"] } as CatalogBook;
  const series = {
    title: "Dune", author: "Frank Herbert", url: "https://www.listofbooks.net/series/dune",
    order: "publication", totalBooks: 6, position: 1, source: "List Of Books",
    books: [{ title: "Dune", number: 1, position: 1, role: "core", year: 1965 }], booksOmitted: 0,
  } as SeriesLookup;
  it("adds only empty fields from a matching ISBN and validated series", () => {
    const { changes, provenance } = planManualEnrichment(book, isbnEdition, series);
    expect(changes.genres).toEqual(["Science Fiction"]);
    expect(changes.series_name).toBe("Dune");
    expect(changes.series_number).toBe(1);
    expect(provenance.genres).toContain("ISBN");
  });
  it("does not overwrite manually assigned genres or series", () => {
    const customized = { ...book, genres: ["Fantasy"], series_name: "Personal series", series_number: 3 };
    const { changes } = planManualEnrichment(customized, isbnEdition, series);
    expect(changes.genres).toBeUndefined();
    expect(changes.series_name).toBeUndefined();
    expect(changes.series_number).toBeUndefined();
  });
  it("does not fill genres for unrelated or unverified ISBNs", () => {
    const { changes } = planManualEnrichment(book, { ...isbnEdition, isbn: "9780140449136" }, null);
    expect(changes.genres).toBeUndefined();
  });
});
