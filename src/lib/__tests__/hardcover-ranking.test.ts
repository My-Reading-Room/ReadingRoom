// Hardcover search ranking: its search needs every word in one field, so title + author
// searches surface study guides; results are re-ranked and retried without the author.
import { afterEach, describe, expect, test, vi } from "vitest";

import { matchScore, resetHardcover, searchHardcover } from "@/lib/hardcover";

const doc = (title: string, author: string, users = 0) => ({
  title,
  author_names: author ? [author] : [],
  users_count: users,
});

describe("matchScore", () => {
  const q = "Dune Frank Herbert";
  test("the book itself beats sequels, collections and study guides", () => {
    const dune = matchScore(q, doc("Dune", "Frank Herbert", 18817));
    expect(dune).toBeGreaterThan(matchScore(q, doc("God Emperor of Dune", "Frank Herbert", 3237)));
    expect(dune).toBeGreaterThan(
      matchScore(q, doc("Frank Herbert's Dune Saga Collection", "Frank Herbert", 130)),
    );
    expect(dune).toBeGreaterThan(
      matchScore(q, doc("Summary & Study Guide Dune by Frank Herbert", "BookRags", 2)),
    );
  });
  test("subtitles don't count against a match, but missing authors do", () => {
    const clear = doc(
      "Atomic habits: An Easy & Proven Way to Build Good Habits",
      "James Clear",
      7604,
    );
    expect(matchScore("atomic habits", clear)).toBeGreaterThan(
      matchScore("atomic habits", doc("Atomic Habits", "", 1)),
    );
  });
  test("study aids are only penalized when not searched for", () => {
    const notes = doc("Harry Potter and the Sorcerer's Stone: Spark Notes", "SparkNotes", 5);
    expect(matchScore("harry potter sorcerer's stone", notes)).toBeLessThan(
      matchScore(
        "harry potter sorcerer's stone",
        doc("Harry Potter and the Sorcerer's Stone", "J.K. Rowling", 5),
      ),
    );
    expect(matchScore("sparknotes harry potter", notes)).toBeGreaterThan(5);
  });
});

describe("searchHardcover retries without the author", () => {
  const auth = { token: "t", userAgent: "test" };
  const hits = (docs: object[]) => ({
    data: { search: { results: { hits: docs.map((document) => ({ document })) } } },
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    resetHardcover();
  });

  test("a weak first page triggers a search without the last word, ranked against the full query", async () => {
    const queries: string[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      const { variables } = JSON.parse(String(init.body));
      queries.push(variables.q);
      const page =
        variables.q === "the hobbit tolkien"
          ? [
              {
                id: 1,
                title: "The Hobbit: A Graphic Novel",
                author_names: ["Chuck Dixon", "J.R.R. Tolkien"],
                users_count: 8,
              },
            ]
          : [
              {
                id: 2,
                title: "The Hobbit, or There and Back Again",
                author_names: ["J.R.R. Tolkien"],
                users_count: 15484,
              },
            ];
      return { ok: true, status: 200, json: async () => hits(page) };
    });
    const results = await searchHardcover(auth, "the hobbit tolkien");
    expect(queries).toEqual(["the hobbit tolkien", "the hobbit"]);
    expect(results.map((b) => b.key)).toEqual(["hardcover:2", "hardcover:1"]);
  });

  test("a confident first page costs one request", async () => {
    const queries: string[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      queries.push(JSON.parse(String(init.body)).variables.q);
      return {
        ok: true,
        status: 200,
        json: async () =>
          hits([{ id: 3, title: "Dune", author_names: ["Frank Herbert"], users_count: 18817 }]),
      };
    });
    await searchHardcover(auth, "Dune Frank Herbert");
    expect(queries).toEqual(["Dune Frank Herbert"]);
  });
});
