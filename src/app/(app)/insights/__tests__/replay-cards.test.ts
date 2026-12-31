// The annual deck: which cards appear, in what order, and what the goal message says.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "vitest";
import assert from "node:assert/strict";

import { goalMessage, replayCards, replayShareText } from "@/app/(app)/insights/replay/cards";
import { replayModel } from "@/app/(app)/insights/replay/model";

const finished = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `b${i}`,
    title: `Book ${i}`,
    author: `Writer ${i}`,
    genres: ["Fantasy"],
    status: "finished",
    finished_on: `2026-0${(i % 9) + 1}-10`,
    page_count: 200 + i * 10,
    rating: 3 + (i % 3) * 0.5,
  }));
const model = ({ books = finished(0), sessions = [], target = null, today = "2026-12-20" }) =>
  replayModel(
    {
      books,
      sessions,
      goals: target ? [{ year: 2026, books_target: target }] : [],
      goalHistory: [],
      profile: { tracking_start_date: "2026-01-01", tracking_start_goal_minutes: 30 },
      editable: true,
      ownerId: "me",
    } as never,
    today,
    2026,
  );
const html = (cards: ReturnType<typeof replayCards>, id: string) =>
  renderToStaticMarkup(createElement("div", null, cards.find((c) => c.id === id)!.content));

test("the goal message celebrates, encourages, or stays quiet without a goal", () => {
  const say = (done: number, target: number | null, today?: string) =>
    goalMessage(model({ books: finished(done), target, today }));
  assert.match(say(15, 12)!, /beat your goal by 3 books/);
  assert.match(say(12, 12)!, /met your goal/);
  assert.match(say(11, 12)!, /^1 book to go/);
  assert.match(say(11, 12, "2027-02-01")!, /You finished 11 books/);
  assert.equal(say(5, null), null);
});

test("a full year shows all fourteen cards in order", () => {
  const books = [
    ...finished(3),
    { ...finished(1)[0], id: "old", author: "Known", finished_on: "2020-01-01" },
  ];
  const sessions = [
    ["b0", "2026-01-05", 90, 60, "08:00"],
    ["b1", "2026-02-05", 70, 90, "21:00"],
  ].map(([user_book_id, session_date, duration_minutes, pages_read, start_local_time]) => ({
    user_book_id,
    session_date,
    duration_minutes,
    pages_read,
    start_local_time,
    activity_mode: "reading",
  }));
  const recap = model({ books, sessions, target: 12 } as never);
  const cards = replayCards(recap);
  assert.deepEqual(
    cards.map((c) => c.id),
    [
      "opening",
      "bookends",
      "goals",
      "numbers",
      "timeline",
      "days",
      "modes",
      "habits",
      "books",
      "lengths",
      "friends",
      "genres",
      "covers",
      "summary",
    ],
  );
  cards.forEach((c, i) => i && assert.notEqual(c.theme, cards[i - 1].theme, c.id));
  assert.match(html(cards, "opening"), /of 12 books finished/);
  assert.match(html(cards, "modes"), /Reading<\/strong><span>100%/);
  assert.match(html(cards, "lengths"), /Fastest read[\s\S]*Book 1/);
  assert.match(html(cards, "friends"), /New authors[\s\S]*Writer 0, Writer 1, Writer 2/);
  assert.match(
    replayShareText(recap),
    /^My Reading Room · 2026 Reading Replay\nBooks finished: 3 of 12/,
  );
});

test("shortest, longest, highest and lowest rated show covers, at most three each", () => {
  const books = finished(8).map((b, i) => ({
    ...b,
    rating: i < 5 ? 5 : 2,
  }));
  const cards = replayCards(model({ books } as never));
  const covers = (id: string, label: string) => {
    const line = html(cards, id).split(`<dt>${label}</dt>`)[1].split("</dd>")[0];
    return [(line.match(/class="cover"/g) ?? []).length, line] as const;
  };
  assert.equal(covers("lengths", "Shortest book")[0], 1);
  assert.equal(covers("lengths", "Longest book")[0], 1);
  assert.equal(covers("lengths", "Average length")[0], 0);
  const [shown, line] = covers("genres", "Highest rated");
  assert.equal(shown, 3);
  assert.match(line, /Book 0, Book 1, Book 2 and 2 more/);
  assert.equal(covers("genres", "Lowest rated")[0], 3);
});

test("the whole shelf starts with 24 covers and offers the rest", () => {
  const shelf = (n: number) => html(replayCards(model({ books: finished(n) })), "covers");
  assert.equal(shelf(24).match(/<li/g)!.length, 24);
  assert.doesNotMatch(shelf(24), /<button/);
  assert.equal(shelf(100).match(/<li/g)!.length, 24);
  assert.match(shelf(100), /aria-expanded="false"[^>]*>Show all 100 books/);
});

test("friend cards sit before the shelf, and only when a circle is given", () => {
  const recap = model({ books: finished(2) });
  const line = { label: "Most books", who: "Maya", value: "9 books" };
  const circle = {
    friends: ["Maya", "Sam"],
    readers: [
      { name: "You", books: 2, minutes: 90, pages: null, genre: "Fantasy" },
      { name: "Maya", books: 9, minutes: null, pages: null, genre: null },
      { name: "Sam", books: 1, minutes: 60, pages: 40, genre: null },
    ],
    awards: [line],
    match: {
      name: "Maya",
      shared: 1,
      rated: 0,
      agreed: 0,
      books: [{ title: "Emma", author: null, cover_url: null, mine: null, theirs: 4, label: null }],
      rows: [],
    },
  };
  const ids = (cards: ReturnType<typeof replayCards>) => cards.map((c) => c.id);
  const cards = replayCards(recap, circle);
  assert.deepEqual(ids(cards).slice(-5), ["circle", "awards", "match", "covers", "summary"]);
  cards.forEach((c, i) => i && assert.notEqual(c.theme, cards[i - 1].theme, c.id));
  assert.match(html(cards, "match"), /You: no rating · Maya: 4.00 stars/);
  const table = html(cards, "circle");
  assert.match(table, /You<[\s\S]*Mostly Fantasy[\s\S]*Maya<[\s\S]*Not logged[\s\S]*Sam</);
  assert.doesNotMatch(table, /<button/);
  const many = Array.from({ length: 12 }, () => circle.readers[1]);
  const long = html(replayCards(recap, { ...circle, readers: many }), "circle");
  assert.equal(long.match(/<tr>/g)!.length, 1 + 8);
  assert.match(long, /Show all 11 friends/);
  // One friend: the match card is the comparison, so there is no table of two.
  const pair = replayCards(recap, { ...circle, friends: ["Maya"] });
  assert.deepEqual(ids(pair).slice(-4), ["awards", "match", "covers", "summary"]);
  assert.doesNotMatch(ids(replayCards(recap)).join(), /circle|awards|match/);
  assert.doesNotMatch(replayShareText(recap), /Maya/);
});

test("cards without data are left out", () => {
  assert.deepEqual(
    replayCards(model({})).map((c) => c.id),
    ["opening", "goals", "summary"],
  );
});
