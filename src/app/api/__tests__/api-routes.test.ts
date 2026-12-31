// Route handler tests (#10). Supabase auth is mocked; outbound fetch is stubbed.
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { resetRateLimits } from "@/utils/api/rate-limit";
import { fetchChosenBook, resetCatalogServer } from "@/utils/catalog-server";

import { GET as editions } from "../books/editions/route";
import { GET as isbnLookup } from "../books/isbn/[isbn]/route";
import { GET as search } from "../books/search/route";
import { GET as series } from "../books/series/route";
import { GET as feed } from "../feed/route";
import { GET as seriesLookup } from "../series-lookup/route";

let claims: { sub: string } | null = { sub: "user-1" };
vi.mock("@/utils/supabase/server", () => ({
  createClient: async () => ({
    auth: { getClaims: async () => ({ data: claims ? { claims } : null }) },
    // No rows: a valid book id that isn't visible to this reader.
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }),
    }),
  }),
}));

const req = (path: string) => new NextRequest(new URL(path, "http://localhost:3000"));
const fetchCalls: { url: string; init?: RequestInit }[] = [];
const stubFetch = (respond: (url: string) => unknown, ok = true, status = 200) => {
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    fetchCalls.push({ url: String(url), init });
    return { ok, status, json: async () => respond(String(url)) };
  });
};

const provider = {
  title: "Dune",
  author: "Frank Herbert",
  url: "https://www.listofbooks.net/series/dune?utm_source=api",
  order: "publication",
  totalBooks: 6,
  books: [{ title: "Dune", position: 1, number: 1, role: "core", year: 1965 }],
};

beforeEach(() => {
  claims = { sub: "user-1" };
  fetchCalls.length = 0;
  resetRateLimits();
  vi.unstubAllEnvs();
});
afterEach(() => {
  vi.unstubAllGlobals();
  resetCatalogServer();
});

describe("every route requires a verified signed-in user", () => {
  test.each([
    ["search", () => search(req("/api/books/search?q=dune"))],
    [
      "isbn",
      () =>
        isbnLookup(req("/api/books/isbn/9780441172719"), {
          params: Promise.resolve({ isbn: "9780441172719" }),
        }),
    ],
    ["editions", () => editions(req("/api/books/editions?work=/works/OL1W"))],
    ["series", () => series(req("/api/books/series?book=00000000-0000-4000-8000-000000000000"))],
    ["series", () => seriesLookup(req("/api/series-lookup?mode=status"))],
    ["feed", () => feed(req("/api/feed?cursor=abc"))],
  ])("%s → 401 without claims, and no outbound request", async (_name, call) => {
    claims = null;
    stubFetch(() => ({}));
    const res = await call();
    expect(res.status).toBe(401);
    expect(fetchCalls).toHaveLength(0);
  });
});

describe("/api/books/search", () => {
  test("validates the query", async () => {
    stubFetch(() => ({ docs: [] }));
    expect((await search(req("/api/books/search?q="))).status).toBe(400);
    expect((await search(req(`/api/books/search?q=${"x".repeat(201)}`))).status).toBe(400);
    expect(fetchCalls).toHaveLength(0);
  });

  test("returns normalized results and identifies the app to Open Library", async () => {
    vi.stubEnv("OPEN_LIBRARY_CONTACT", "team@example.org");
    stubFetch(() => ({
      docs: [{ key: "/works/OL1W", title: "Dune", author_name: ["Frank Herbert"] }],
    }));
    const res = await search(req("/api/books/search?q=dune"));
    expect(res.status).toBe(200);
    expect((await res.json()).results[0]).toMatchObject({ kind: "work", title: "Dune" });
    const ua = (fetchCalls[0].init?.headers as Record<string, string>)["User-Agent"];
    expect(ua).toBe("MyReadingRoom (team@example.org)");
  });

  test("the Google Books key is used server-side and never returned to the browser", async () => {
    vi.stubEnv("GOOGLE_BOOKS_API_KEY", "server-secret-key");
    stubFetch((url) =>
      url.includes("openlibrary")
        ? { docs: [] }
        : { items: [{ id: "g1", volumeInfo: { title: "Dune" } }] },
    );
    const res = await search(req("/api/books/search?q=dune"));
    const body = JSON.stringify(await res.json());
    expect(
      fetchCalls.some(
        (c) => c.url.includes("googleapis.com") && c.url.includes("key=server-secret-key"),
      ),
    ).toBe(true);
    expect(body).not.toContain("server-secret-key");
  });

  test("rate limits each user separately", async () => {
    stubFetch(() => ({ docs: [] }));
    for (let i = 0; i < 60; i++)
      expect((await search(req("/api/books/search?q=a"))).status).toBe(200);
    const limited = await search(req("/api/books/search?q=a"));
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(0);
    claims = { sub: "user-2" };
    expect((await search(req("/api/books/search?q=a"))).status).toBe(200);
  });
});

test("Open Library calls are identified, cached and never send the Google key", async () => {
  vi.stubEnv("GOOGLE_BOOKS_API_KEY", "server-secret-key");
  stubFetch(() => ({
    docs: [{ key: "/works/OL1W", title: "Dune", author_name: ["Frank Herbert"] }],
  }));
  await search(req("/api/books/search?q=dune"));
  await search(req("/api/books/search?q=dune"));
  expect(fetchCalls).toHaveLength(1); // second identical lookup served from cache
  const ol = fetchCalls[0];
  expect(ol.url).toMatch(/^https:\/\/openlibrary\.org\//);
  expect(ol.url).not.toContain("server-secret-key");
  expect((ol.init?.headers as Record<string, string>)["User-Agent"]).toBe("MyReadingRoom");
});

test("/api/books/isbn rejects invalid ISBNs before any request", async () => {
  stubFetch(() => ({}));
  const res = await isbnLookup(req("/api/books/isbn/123"), {
    params: Promise.resolve({ isbn: "123" }),
  });
  expect(res.status).toBe(400);
  expect(fetchCalls).toHaveLength(0);
});

test("/api/books/editions only accepts Open Library work keys", async () => {
  stubFetch(() => ({ entries: [] }));
  for (const work of [
    "/books/OL1M",
    "/works/OL1W/../../people",
    "https://evil.example/works/OL1W",
    "",
  ]) {
    const res = await editions(req(`/api/books/editions?work=${encodeURIComponent(work)}`));
    expect(res.status, work).toBe(400);
  }
  expect(fetchCalls).toHaveLength(0);
  expect((await editions(req("/api/books/editions?work=/works/OL893415W"))).status).toBe(200);
  expect(fetchCalls[0].url).toBe("https://openlibrary.org/works/OL893415W/editions.json?limit=50");
});

// Ported from the legacy series-lookup handler test (legacy/tests/series-catalog-v243.test.mjs).
test("/api/series-lookup keeps the provider key on the server and sanitizes results", async () => {
  let res = await seriesLookup(req("/api/series-lookup?mode=status"));
  expect((await res.json()).configured).toBe(false);
  res = await seriesLookup(req("/api/series-lookup?mode=series&series=Dune"));
  expect(res.status).toBe(503);

  vi.stubEnv("LOB_API_KEY", "private-test-token");
  stubFetch(() => ({ results: [provider] }));
  res = await seriesLookup(req("/api/series-lookup?mode=series&series=Dune"));
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.result.totalBooks).toBe(6);
  expect(body.result.url).toMatch(/listofbooks.net/);
  expect(JSON.stringify(body)).not.toContain("private-test-token");
  expect(fetchCalls[0].url).toMatch(/get-reading-order\?series=Dune/);
  expect((fetchCalls[0].init?.headers as Record<string, string>).Authorization).toBe(
    "Bearer private-test-token",
  );

  res = await seriesLookup(req("/api/series-lookup?mode=series&series=!"));
  expect(res.status).toBe(400);

  stubFetch(() => ({ results: [{ ...provider, url: "javascript:alert(1)" }] }));
  res = await seriesLookup(req("/api/series-lookup?mode=series&series=Dune"));
  expect((await res.json()).result).toBeNull();
});

describe("Hardcover (HARDCOVER_SECRET set)", () => {
  const edition = {
    id: 33634996,
    title: "Why We Can't Have Nice Things: How Legal Reformers Accidentally Broke America",
    isbn_10: "1324106298",
    isbn_13: "9781324106296",
    pages: 256,
    edition_format: "Hardcover",
    release_date: "2026-12-01",
    release_year: null,
    reading_format: { format: "Read" },
    publisher: { name: "W. W. Norton & Company" },
    book: {
      id: 3233052,
      title: "Why We Can't Have Nice Things",
      release_year: 2026,
      description: "<p>How reform broke government.</p>",
      cached_contributors: [{ author: { name: "Nicholas Bagley" }, contribution: "Author" }],
      cached_tags: { Genre: [{ tag: "Politics" }, { tag: "Nonfiction" }] },
    },
  };
  const hit = (document: unknown) => ({ document });
  const searchReply = (hits: unknown[]) => ({ data: { search: { results: { hits } } } });

  /** Stub Hardcover (by its POST body) and Open Library (by URL). */
  const stubBoth = (
    hardcover: (body: { query: string; variables: Record<string, unknown> }) => unknown,
    status = 200,
  ) => {
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      fetchCalls.push({ url: String(url), init });
      if (String(url).startsWith("https://api.hardcover.app/")) {
        return {
          ok: status === 200,
          status,
          headers: new Headers(status === 429 ? { "Retry-After": "30" } : {}),
          json: async () => hardcover(JSON.parse(String(init?.body))),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          docs: [{ key: "/works/OL1W", title: "Open Library result", author_name: ["A"] }],
        }),
      };
    });
  };
  const hardcoverCalls = () => fetchCalls.filter((c) => c.url.includes("hardcover.app"));

  beforeEach(() => vi.stubEnv("HARDCOVER_SECRET", "hc-private-token"));

  test("searches Hardcover first, server-side, and never returns the token", async () => {
    stubBoth(() =>
      searchReply([
        hit({
          id: "3233052",
          title: edition.title,
          author_names: ["Nicholas Bagley"],
          release_year: 2026,
          pages: 256,
          isbns: ["1324106298", "9781324106296"],
        }),
        hit({ id: "not-a-number", title: "Dropped" }),
      ]),
    );
    const res = await search(req("/api/books/search?q=why%20we%20can't%20have%20nice%20things"));
    const body = await res.json();
    expect(body.results).toHaveLength(1);
    expect(body.results[0]).toMatchObject({
      kind: "work",
      source: "hardcover",
      key: "hardcover:3233052",
      author: "Nicholas Bagley",
      page_count: 256,
      cover_url: "https://covers.openlibrary.org/b/isbn/9781324106296-M.jpg?default=false",
    });
    expect(JSON.stringify(body)).not.toContain("hc-private-token");
    expect(fetchCalls.every((c) => c.url.includes("hardcover.app"))).toBe(true);
    const init = hardcoverCalls()[0].init!;
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer hc-private-token");
  });

  test("an ISBN finds the exact Hardcover printing", async () => {
    stubBoth((body) => {
      expect(body.variables).toEqual({ isbn: "9781324106296" });
      return { data: { editions: [edition] } };
    });
    const res = await search(req("/api/books/search?q=978-1-324-10629-6"));
    expect((await res.json()).results[0]).toMatchObject({
      kind: "edition",
      edition_key: "hardcover:33634996",
      isbn: "9781324106296",
      publisher: "W. W. Norton & Company",
      binding: "Hardcover",
      edition_year: 2026,
      description: "How reform broke government.",
      genres: ["Politics & Society", "Nonfiction"],
    });
  });

  test("falls back to Open Library when Hardcover fails or finds nothing", async () => {
    stubBoth(() => ({}), 500);
    let res = await search(req("/api/books/search?q=dune"));
    expect((await res.json()).results[0]).toMatchObject({ source: "openlibrary" });

    fetchCalls.length = 0;
    stubBoth(() => searchReply([]));
    res = await search(req("/api/books/search?q=another"));
    expect((await res.json()).results[0]).toMatchObject({ source: "openlibrary" });

    stubBoth(() => ({ errors: [{ message: "insufficient_scope" }] }));
    res = await search(req("/api/books/search?q=third"));
    expect((await res.json()).results[0]).toMatchObject({ source: "openlibrary" });
  });

  test("after a 429, Hardcover is skipped until Retry-After passes", async () => {
    stubBoth(() => ({}), 429);
    await search(req("/api/books/search?q=one"));
    await search(req("/api/books/search?q=two"));
    expect(hardcoverCalls()).toHaveLength(1);
  });

  test("without a token, Hardcover is never contacted", async () => {
    vi.stubEnv("HARDCOVER_SECRET", "");
    stubBoth(() => searchReply([]));
    await search(req("/api/books/search?q=dune"));
    expect(hardcoverCalls()).toHaveLength(0);
  });

  test("editions of a Hardcover book, by numeric id only", async () => {
    stubBoth((body) => {
      expect(body.variables).toEqual({ id: 3233052 });
      return { data: { editions: [edition, { ...edition, id: -1 }] } };
    });
    for (const work of [
      "hardcover:",
      "hardcover:1x",
      "hardcover:1 OR 1",
      "hardcover:1234567890123",
    ]) {
      const res = await editions(req(`/api/books/editions?work=${encodeURIComponent(work)}`));
      expect(res.status, work).toBe(400);
    }
    expect(fetchCalls).toHaveLength(0);
    const res = await editions(req("/api/books/editions?work=hardcover:3233052"));
    const { editions: list } = await res.json();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ key: "hardcover:33634996", page_count: 256 });
  });

  test("adding re-fetches the chosen printing by id; a book uses its default printing", async () => {
    stubBoth((body) =>
      body.query.includes("books_by_pk")
        ? { data: { books_by_pk: { default_physical_edition_id: 33634996 } } }
        : { data: { editions_by_pk: body.variables.id === 33634996 ? edition : null } },
    );
    const chosen = await fetchChosenBook({
      kind: "edition",
      source: "hardcover",
      key: "hardcover:33634996",
      edition_key: "hardcover:33634996",
    });
    expect(chosen).toMatchObject({ isbn: "9781324106296", page_count: 256 });
    expect(
      await fetchChosenBook({ kind: "work", source: "hardcover", key: "hardcover:3233052" }),
    ).toMatchObject({ edition_key: "hardcover:33634996" });
    expect(
      await fetchChosenBook({ kind: "edition", source: "hardcover", key: "hardcover:1" }),
    ).toBeNull();
  });
});

test("/api/books/series only accepts a book id, before any lookup", async () => {
  stubFetch(() => ({}));
  for (const book of ["", "1", "../x", "hardcover:1"]) {
    const res = await series(req(`/api/books/series?book=${encodeURIComponent(book)}`));
    expect(res.status, book).toBe(400);
  }
  expect(fetchCalls).toHaveLength(0);
  // Seed and imported ids aren't always RFC 4122 v4; any 8-4-4-4-12 hex id passes validation.
  const res = await series(req("/api/books/series?book=163339e0-0869-cad0-93d2-842622d9313b"));
  expect(res.status).toBe(404);
  expect(fetchCalls).toHaveLength(0);
});

test("/api/feed rejects a missing or forged cursor, type or group before any query", async () => {
  const valid = Buffer.from(
    JSON.stringify({ date: "2026-01-05", localTime: null, kind: "started", ownerId: "u", id: "e" }),
  ).toString("base64url");
  for (const query of [
    "",
    "cursor=",
    "cursor=not-a-cursor",
    `cursor=${Buffer.from(JSON.stringify({ date: "2026-01-05" })).toString("base64url")}`,
    `cursor=${valid}&type=everything`,
    `cursor=${valid}&group=../../etc`,
  ]) {
    const res = await feed(req(`/api/feed?${query}`));
    expect(res.status, query).toBe(400);
  }
});
