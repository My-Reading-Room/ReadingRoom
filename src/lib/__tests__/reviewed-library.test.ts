import { expect, test } from "vitest";

import type { CatalogBook } from "@/lib/catalog";
import { editionBlockReason, editionFields, sameCatalogWork } from "@/lib/edition-switch";
import { parseGoodreads } from "@/lib/goodreads-import";
import {
  goodreadsShelves,
  matchGoodreadsBook,
  parseGoodreadsDateEvidence,
  planDateEvidence,
  sourceDate,
} from "@/lib/goodreads-review";
import { fieldDiff } from "@/lib/library-changes";
import { bulkSeriesGroups, confirmBulkSeries } from "@/lib/series-backfill";
import { normalizeSeriesResult } from "@/lib/series-catalog";

test("source identity wins, ISBNs identify editions, and same-title variants need review", () => {
  const books = [
    {
      id: "1",
      title: "Example",
      author: "A. Reader",
      isbn: "9780441172719",
      goodreads_book_id: "11",
    },
    {
      id: "2",
      title: "Example",
      author: "A. Reader",
      isbn: "9780547928227",
      goodreads_book_id: "12",
    },
  ];
  expect(matchGoodreadsBook({ title: "Example", goodreads_book_id: "11" }, books)).toMatchObject({
    kind: "match",
    book: { id: "1" },
  });
  expect(matchGoodreadsBook({ title: "Example", isbn: "0441172717" }, books)).toMatchObject({
    kind: "match",
    book: { id: "1" },
  });
  expect(matchGoodreadsBook({ title: "Example" }, books).kind).toBe("conflict");
  expect(
    matchGoodreadsBook({ title: "Example", author: "A Reader", isbn: "9780140449136" }, [books[0]])
      .kind,
  ).toBe("conflict");
  expect(matchGoodreadsBook({ title: "Example", author: "Someone Else" }, [books[0]]).kind).toBe(
    "conflict",
  );
});

test("Goodreads CSV retains book ID, custom shelf punctuation and separate ordinal positions", () => {
  const rows = parseGoodreads(
    'Book Id,Title,Author,Exclusive Shelf,Bookshelves,Bookshelves with positions\n33,Example,A Reader,read,"read,été,planned","read (#1),Été (#4),planned (#2)"',
    { userId: "owner" },
  );
  expect(rows[0].goodreads_book_id).toBe("33");
  expect(rows[0].status).toBe("finished");
  expect(rows[0].custom_shelves).toEqual([
    { key: "été", name: "Été", position: 4 },
    { key: "planned", name: "planned", position: 2 },
  ]);
  expect(goodreadsShelves("fantasy,FANTASY", "fantasy (#3)")).toHaveLength(1);
});

test("date review reads real export shapes, only fills a uniquely evidenced finish, and is idempotent", () => {
  const passes = parseGoodreadsDateEvidence(
    JSON.stringify([
      { explanation: [] },
      {
        book: "Example",
        state: "COMPLETED",
        started_at: "2026-01-02 00:00:00 UTC",
        ended_at: "2026-03-01 00:00:00 UTC",
      },
      {
        book: "Example",
        state: "COMPLETED",
        started_at: "2026-05-03 00:00:00 UTC",
        ended_at: "2026-06-01 00:00:00 UTC",
      },
      { book: "Partial", state: "COMPLETED", started_at: "2026-05", ended_at: "2026-06" },
    ]),
    "passes",
  );
  const events = parseGoodreadsDateEvidence(
    JSON.stringify([
      { explanation: [] },
      {
        activities: [
          {
            activity_type: "BookStatusWantToRead",
            activity: "(not provided)",
            product: "Example",
            created_at: "2026-01-01T01:00:00+02:00",
          },
        ],
        feeds: [
          {
            activity_type: "BookStatusWantToRead",
            activity: "Other reader’s activity",
            created_at: "2026-01-01 07:00:00 UTC",
          },
        ],
      },
    ]),
    "activity",
  );
  const book = {
    id: "b",
    title: "Example",
    status: "finished",
    finished_on: "2026-03-01",
    rating: 4.5,
    notes: "Keep",
    current_page: 400,
  };
  const plan = planDateEvidence([...passes, ...events], [book], "2026-11-23");
  const fields = plan.changes[0].fields;
  expect(fields).toEqual({ started_on: "2026-01-02", tbr_added_on: "2025-12-31" });
  expect(fieldDiff(book, fields).before_fields).toEqual({ started_on: null, tbr_added_on: null });
  expect(
    planDateEvidence([...passes, ...events], [{ ...book, ...fields }], "2026-11-23").changes,
  ).toEqual([]);
  expect(planDateEvidence(passes, [{ ...book, finished_on: null }], "2026-11-23").changes).toEqual([]);
  const onlyCompleted = passes.filter((pass) => pass.end === "2026-03-01");
  expect(planDateEvidence(onlyCompleted, [{ ...book, started_on: null, finished_on: null }], "2026-11-23").changes[0].fields).toEqual({
    started_on: "2026-01-02",
    finished_on: "2026-03-01",
  });
  expect(sourceDate("2026-02-31 00:00:00 UTC", "pass")).toBeNull();
});

test("series lookups require an exact installment and author and preserve separately authored groups", () => {
  const books = [
    { id: "1", title: "A (Series #1)", author: "First Author" },
    {
      id: "2",
      title: "B (Series #1)",
      author: "Other Author",
      series_number: 1,
      series_total: 2,
      series_total_source: "manual",
    },
  ];
  const groups = bulkSeriesGroups(books);
  expect(groups).toHaveLength(2);
  const result = normalizeSeriesResult({
    title: "Series",
    author: "First Author",
    url: "https://www.listofbooks.net/series/series",
    books: [{ title: "A", position: 1 }],
    totalBooks: 2,
  });
  if (!result) throw new Error("Invalid series fixture");
  expect(confirmBulkSeries(books[0], result)).toBe(true);
  expect(confirmBulkSeries(books[1], result)).toBe(false);
});

test("edition review preserves an external manual cover and blocks incompatible rereads and chapter maps", () => {
  const current = {
    id: "id",
    title: "Example",
    author: "A Reader",
    current_page: 40,
    cover_url: "https://example.com/my.png",
  };
  const edition = {
    kind: "edition",
    source: "openlibrary",
    key: "/books/OL2M",
    title: "Example",
    author: "A Reader",
    isbn: "9780547928227",
    cover_url: "https://covers.openlibrary.org/b/id/2-M.jpg",
    page_count: 200,
    binding: "Paperback",
    edition_year: 2001,
  } as CatalogBook;
  expect(sameCatalogWork(current, edition)).toBe(true);
  expect(editionFields(current, edition, false)).not.toHaveProperty("cover_url");
  expect(editionFields(current, edition, true)).toMatchObject({ cover_url: edition.cover_url });
  expect(editionBlockReason(current, [{ read_number: 2, end_page: 211 }], false, 200)).toMatch(
    /saved reading session/,
  );
  expect(editionBlockReason(current, [], true, 200)).toMatch(/chapter maps/);
  expect(editionBlockReason(current, [], false, null)).toMatch(/Current page/);
});
