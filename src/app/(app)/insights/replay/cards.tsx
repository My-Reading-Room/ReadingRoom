import { useState } from "react";

import { BookCover } from "@/components/BookCover";
import { Icon } from "@/components/Icon";
import { Rating } from "@/components/Rating";
import type { CircleReader, ReplayCircle, SharedBook } from "@/lib/replay-circle";
import { waitText, type Extreme, type RecordDay } from "@/lib/replay-highlights";
import type { BookInput } from "@/lib/types";

import type { Recap } from "./model";

export type Card = {
  id: string;
  tag: string;
  title: string;
  /** Panel paint (.replay-theme-* in paper.css); neighbours never share one. */
  theme: string;
  content: React.ReactNode;
};

const METHOD: Record<string, string> = {
  reading: "Reading",
  audiobook: "Listening",
  read_listen: "Read + Listen",
};
// Pie paints, checked for colour blindness and contrast on their own panels.
const MODE_PAINT: Record<string, string> = {
  reading: "#2f97c1",
  audiobook: "#c9921a",
  read_listen: "#d95f6b",
};
const CLOCK_PAINT: Record<string, string> = {
  morning: "#c9921a",
  midday: "#2f97c1",
  afternoon: "#d0574a",
  evening: "#2fa58f",
  night: "#9b78dc",
};
const WEEKDAY_FULL: Record<string, string> = {
  Sun: "Sunday",
  Mon: "Monday",
  Tue: "Tuesday",
  Wed: "Wednesday",
  Thu: "Thursday",
  Fri: "Friday",
  Sat: "Saturday",
};

const nf = (n: unknown) => Math.round(Number(n) || 0).toLocaleString("en-US");
const hm = (n: unknown) => {
  const m = Math.round(Number(n) || 0);
  return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m` : `${m}m`;
};
const count = (n: number, word: string) => `${nf(n)} ${word}${n === 1 ? "" : "s"}`;
const speedText = (n: number) => `${n.toFixed(1)} pages/hour`;
const dayText = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
const monthText = (month: string) =>
  new Date(`${month}-01T12:00:00Z`).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" });
/** How many tied books or names a line spells out. */
const NAMED = 3;
/** Up to three names, then "and 4 more". */
const names = (all: (string | null | undefined)[]) =>
  all.length > NAMED
    ? `${all.slice(0, NAMED).join(", ")} and ${all.length - NAMED} more`
    : all.join(", ");
const titles = (books: BookInput[]) => names(books.map((b) => b.title || "Untitled"));

/** The line under the year's book count; null when no annual goal was saved. */
export function goalMessage(r: Recap): string | null {
  if (!r.challenge) return null;
  const { done, target } = r.challenge;
  const left = target - done;
  if (left < 0) return `You beat your goal by ${count(-left, "book")}. What a year!`;
  if (left === 0) return "You met your goal exactly. Well done!";
  if (r.period.full)
    return done
      ? `You finished ${count(done, "book")}, and every one of them counts.`
      : "Some years are for other things. Your next book will be waiting.";
  return done
    ? `${count(left, "book")} to go. Every page brings you closer!`
    : "Your first finish is still ahead of you. Every page counts!";
}

/** The plain-text recap a reader can copy; matches the summary card. */
export function replayShareText(r: Recap) {
  const lines = [`My Reading Room · ${r.period.label} Reading Replay`];
  for (const [label, value] of summary(r)) lines.push(`${label}: ${value}`);
  return lines.join("\n");
}

/** Label and value pairs for the summary card and the copied text; empty ones are left out. */
function summary(r: Recap): [string, string][] {
  const items: [string, string][] = [
    [
      "Books finished",
      r.challenge ? `${nf(r.finished.length)} of ${nf(r.challenge.target)}` : nf(r.finished.length),
    ],
  ];
  if (r.minutes > 0) items.push(["Reading time", hm(r.minutes)]);
  if (r.pages > 0) items.push(["Pages", nf(r.pages)]);
  if (r.estimatedPages != null)
    items.push(["Estimated pages (percentage logs)", `~${nf(r.estimatedPages)}`]);
  if (r.activeDays) items.push(["Days you read", nf(r.activeDays)]);
  if (r.bestStreak) items.push(["Longest streak", count(r.bestStreak, "day")]);
  if (r.goal?.days) items.push(["Daily goals met", `${nf(r.goal.daysMet)} of ${nf(r.goal.days)}`]);
  if (r.topBooks[0]) items.push(["Most time with", r.topBooks[0].book.title || "Untitled"]);
  if (r.topGenres[0]) items.push(["Top genre", r.topGenres[0].genre]);
  if (r.topClock) items.push(["Favorite time to read", r.topClock.label]);
  if (r.averageRating != null)
    items.push(["Average rating", `${r.averageRating.toFixed(2)} stars`]);
  return items;
}

function Fact({ number, label }: { number: React.ReactNode; label: string }) {
  return (
    <div className="replay-fact">
      <strong>{number}</strong>
      <span>{label}</span>
    </div>
  );
}

function Split({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <div className="replay-small-split">
      {items.map(([label, value]) => (
        <div key={label}>
          <span>{label}</span>
          <strong>{value}</strong>
        </div>
      ))}
    </div>
  );
}

/**
 * A list of superlatives: what it is, the value, and the book or day it belongs to.
 * Lines with `covers` show the same books their note names.
 */
function Lines({ items }: { items: Line[] }) {
  return (
    <dl className="replay-lines">
      {items.map(({ label, value, note, covers }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>
            {covers && (
              <div className="replay-line-covers" aria-hidden="true">
                {covers.slice(0, NAMED).map((book, i) => (
                  <BookCover
                    key={book.id ?? i}
                    title={book.title || "A good book"}
                    coverUrl={book.cover_url}
                  />
                ))}
              </div>
            )}
            <strong>{value}</strong>
            {note && <span>{note}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
type Line = { label: string; value: React.ReactNode; note?: string; covers?: BookInput[] };

type Slice = { id: string; label: string; minutes: number; speed: number | null; paint: string };

/** A pie of reading time; the legend beside it states every share, time and speed as text. */
function Pie({ slices, label }: { slices: Slice[]; label: string }) {
  const total = slices.reduce((n, s) => n + s.minutes, 0);
  const share = (s: Slice) => `${Math.round((100 * s.minutes) / total)}%`;
  const point = (turn: number) => {
    const angle = turn * 2 * Math.PI - Math.PI / 2;
    return `${(50 + 48 * Math.cos(angle)).toFixed(3)} ${(50 + 48 * Math.sin(angle)).toFixed(3)}`;
  };
  const shown = slices.filter((s) => s.minutes > 0);
  const starts = shown.map((_, i) => shown.slice(0, i).reduce((n, s) => n + s.minutes, 0) / total);
  return (
    <div className="replay-pie-layout">
      <svg className="replay-pie" viewBox="0 0 100 100" role="img" aria-label={label}>
        {shown.map((s, i) => {
          const end = starts[i] + s.minutes / total;
          const tip = <title>{`${s.label}: ${share(s)}, ${hm(s.minutes)}`}</title>;
          return shown.length === 1 ? (
            <circle key={s.id} cx="50" cy="50" r="48" fill={s.paint}>
              {tip}
            </circle>
          ) : (
            <path
              key={s.id}
              fill={s.paint}
              d={`M50 50 L${point(starts[i])} A48 48 0 ${s.minutes / total > 0.5 ? 1 : 0} 1 ${point(end)} Z`}
            >
              {tip}
            </path>
          );
        })}
      </svg>
      <ul className="replay-pie-legend">
        {slices.map((s) => (
          <li key={s.id}>
            <i style={{ background: s.paint }} aria-hidden="true" />
            <strong>{s.label}</strong>
            <span>{share(s)}</span>
            <small>
              {s.minutes > 0 ? hm(s.minutes) : "No time logged"}
              {s.speed != null && ` · ${speedText(s.speed)}`}
            </small>
          </li>
        ))}
      </ul>
    </div>
  );
}

function BookTile({ book, rank, note }: { book: BookInput; rank?: string; note: string }) {
  return (
    <article className="replay-book">
      {rank && <div className="replay-book-rank">{rank}</div>}
      <BookCover
        title={book.title || "A good book"}
        author={book.author}
        coverUrl={book.cover_url}
      />
      <strong>{book.title}</strong>
      <span>{book.author || ""}</span>
      <small>{note}</small>
    </article>
  );
}

/** Covers shown before the reader asks for the rest: about one phone screen. */
const SHELF_FIRST = 24;

/** Every finished book's cover. A long shelf starts short and opens in place. */
function WholeShelf({ books }: { books: BookInput[] }) {
  const [open, setOpen] = useState(false);
  const shown = open ? books : books.slice(0, SHELF_FIRST);
  return (
    <>
      <ul className="replay-wall" id="replay-wall" aria-live="off">
        {shown.map((book, i) => (
          <li key={book.id ?? i} title={book.title ?? undefined}>
            <BookCover title={book.title || "A good book"} coverUrl={book.cover_url} />
            <span className="sr-only">{book.title}</span>
          </li>
        ))}
      </ul>
      {books.length > SHELF_FIRST && (
        <button
          type="button"
          className="btn replay-wall-more"
          aria-expanded={open}
          aria-controls="replay-wall"
          onClick={() => setOpen(!open)}
        >
          {open ? "Show fewer" : `Show all ${nf(books.length)} books`}
        </button>
      )}
    </>
  );
}

const extremeLine = (
  label: string,
  extreme: Extreme | null,
  value: (n: number) => React.ReactNode,
): Line[] => (extreme ? [{ label, value: value(extreme.value), note: titles(extreme.books) }] : []);
/** The same line with the covers of the books it names. */
const coverLine = (...args: Parameters<typeof extremeLine>): Line[] =>
  extremeLine(...args).map((line) => ({ ...line, covers: args[1]?.books }));
const dayLine = (label: string, day: RecordDay | null, value: (n: number) => string): Line[] =>
  day
    ? [
        {
          label,
          value: dayText(day.date),
          note: `${value(day.value)}${day.others ? `, matched on ${count(day.others, "other day")}` : ""}`,
        },
      ]
    : [];

const starText = (who: string, rating: number | null) =>
  rating == null ? `${who}: no rating` : `${who}: ${rating.toFixed(2)} stars`;
const sharedNote = (book: SharedBook, name: string) =>
  book.mine == null && book.theirs == null
    ? "Not rated yet"
    : `${starText("You", book.mine)} · ${starText(name, book.theirs)}`;

/** People in the comparison before the reader asks for the rest. */
const CIRCLE_FIRST = 8;

/** The reader and their friends side by side, a row each. A dash means nothing was logged. */
function CircleTable({ readers }: { readers: CircleReader[] }) {
  const [open, setOpen] = useState(false);
  const missing = (
    <>
      <span aria-hidden="true">–</span>
      <span className="sr-only">Not logged</span>
    </>
  );
  return (
    <>
      <table className="replay-versus replay-circle" id="replay-circle">
        <thead>
          <tr>
            <th scope="col">
              <span className="sr-only">Reader</span>
            </th>
            <th scope="col">Books</th>
            <th scope="col">Time</th>
            <th scope="col">Pages</th>
          </tr>
        </thead>
        <tbody>
          {(open ? readers : readers.slice(0, CIRCLE_FIRST)).map((r, i) => (
            <tr key={i}>
              <th scope="row">
                <span className="replay-circle-name">{r.name}</span>
                {r.genre && <small>Mostly {r.genre}</small>}
              </th>
              <td>{nf(r.books)}</td>
              <td>{r.minutes == null ? missing : hm(r.minutes)}</td>
              <td>{r.pages == null ? missing : nf(r.pages)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {readers.length > CIRCLE_FIRST && (
        <button
          type="button"
          className="btn replay-wall-more"
          aria-expanded={open}
          aria-controls="replay-circle"
          onClick={() => setOpen(!open)}
        >
          {open ? "Show fewer" : `Show all ${nf(readers.length - 1)} friends`}
        </button>
      )}
    </>
  );
}

/**
 * The friend cards, for the owner's own Replay only (they can mention any of
 * their friends). With one friend, the match card is already the comparison.
 */
function circleCards(circle: ReplayCircle, year: string): Card[] {
  const { friends, readers, awards, match } = circle;
  const pair = friends.length === 1;
  const cards: Card[] = [];
  if (!pair)
    cards.push({
      id: "circle",
      tag: `You and your friends in ${year}`,
      title: "Your reading circle",
      theme: "aurora",
      content: <CircleTable readers={readers} />,
    });
  if (awards.length > 0)
    cards.push({
      id: "awards",
      tag: "Friendly honors",
      title: "Who did what",
      theme: "gold",
      content: (
        <Lines items={awards.map((a) => ({ label: a.label, value: a.who, note: a.value }))} />
      ),
    });
  if (match && (match.books.length > 0 || match.rows.length > 0))
    cards.push({
      id: "match",
      tag: match.shared && !pair ? "Your closest match" : "Side by side",
      title: `You and ${match.name}`,
      theme: "ink",
      content: (
        <>
          {match.shared > 0 && (
            <p className="replay-circle-names">
              You have both finished {count(match.shared, "book")}.
              {match.rated > 0 &&
                ` Your ratings were within half a star on ${nf(match.agreed)} of ${nf(match.rated)}.`}
            </p>
          )}
          {match.books.length > 0 && (
            <div className="replay-book-grid replay-match-books">
              {match.books.map((book) => (
                <BookTile
                  key={book.title}
                  book={book}
                  rank={book.label ?? "Also shared"}
                  note={sharedNote(book, match.name)}
                />
              ))}
            </div>
          )}
          {match.rows.length > 0 && (
            <table className="replay-versus">
              <thead>
                <tr>
                  <th scope="col">
                    <span className="sr-only">Measure</span>
                  </th>
                  <th scope="col">You</th>
                  <th scope="col">{match.name}</th>
                </tr>
              </thead>
              <tbody>
                {match.rows.map((row) => (
                  <tr key={row.label}>
                    <th scope="row">{row.label}</th>
                    <td>{row.mine}</td>
                    <td>{row.theirs}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="replay-muted">
            Shared books count finishes from any year. Only you see your friend cards.
          </p>
        </>
      ),
    });
  return cards;
}

/** The annual story, in order. Cards and lines without real data are left out. */
export function replayCards(r: Recap, circle: ReplayCircle | null = null): Card[] {
  const h = r.highlights;
  const year = r.period.label;
  const list: (Card | false)[] = [];
  const message = goalMessage(r);

  list.push({
    id: "opening",
    tag: "Your annual Replay",
    title: "Your year in books",
    theme: "aurora",
    content: (
      <>
        <div className="replay-hero-number">{nf(r.finished.length)}</div>
        <p className="replay-hero-label">
          {r.challenge
            ? `of ${count(r.challenge.target, "book")} finished`
            : `${r.finished.length === 1 ? "book" : "books"} finished`}
        </p>
        {message && (
          <>
            <div className="replay-hero-rule" />
            <p className="replay-hero-quote">{message}</p>
          </>
        )}
      </>
    ),
  });

  list.push(
    h.first != null && {
      id: "bookends",
      tag: "First and last",
      title: h.last ? "Where your year began and where it led" : "The book you finished",
      theme: "ink",
      content: (
        <div className="replay-book-grid replay-bookends">
          <div>
            <h3>{h.last ? "First finished" : "Finished"}</h3>
            <BookTile book={h.first.book} note={dayText(h.first.date)} />
          </div>
          {h.last && (
            <div>
              <h3>{r.period.full ? "Last finished" : "Latest finished"}</h3>
              <BookTile book={h.last.book} note={dayText(h.last.date)} />
            </div>
          )}
        </div>
      ),
    },
  );

  list.push(
    r.goal != null &&
      r.goal.days > 0 && {
        id: "goals",
        tag: "Small wins, big stories",
        title: r.goal.daysMet ? "You showed up for your goal" : "Your daily reading goal",
        theme: "coral",
        content: (
          <>
            <div className="replay-goal-number">
              {Math.round((100 * r.goal.daysMet) / r.goal.days)}%
            </div>
            <div className="replay-goal-caption">daily goals achieved</div>
            <div className="replay-goal-meter">
              <div style={{ width: `${Math.min(100, (100 * r.goal.daysMet) / r.goal.days)}%` }} />
            </div>
            <div className="replay-goal-labels">
              <span>{count(r.goal.daysMet, "day")} met</span>
              <span>{count(r.goal.days, "tracked day")}</span>
            </div>
            <p className="replay-muted">
              Uses the goal in effect each day, across all three reading types.
            </p>
          </>
        ),
      },
  );

  list.push(
    r.hasSessionData && {
      id: "numbers",
      tag: "The big picture",
      title: "Every minute adds up",
      theme: "sage",
      content: (
        <>
          <div className="replay-facts">
            <Fact number={hm(r.minutes)} label="Reading time" />
            <Fact number={nf(r.pages)} label="Pages progressed" />
            {r.estimatedPages != null && (
              <Fact number={`~${nf(r.estimatedPages)}`} label="Estimated pages (percentage logs)" />
            )}
            <Fact number={nf(r.activeDays)} label="Active days" />
            <Fact number={nf(r.finished.length)} label="Books completed" />
            <Fact number={nf(r.sessions)} label="Reading sessions" />
            {r.speed.overall.pagesPerHour != null && (
              <Fact
                number={r.speed.overall.pagesPerHour.toFixed(1)}
                label="Measured pages / hour"
              />
            )}
          </div>
          <p className="replay-muted">
            {nf(r.physicalPages)} print pages
            {r.audioPages ? ` + ${nf(r.audioPages)} audio equivalents` : ""}. Combined reading +
            listening counts once.
          </p>
        </>
      ),
    },
  );

  const sparkMax = Math.max(1, ...r.timeline.map((d) => d.value));
  list.push(
    r.peakMonth != null && {
      id: "timeline",
      tag: "The reading journey",
      title: "Twelve chapters of a year",
      theme: "violet",
      content: (
        <>
          <div className="replay-spark" role="img" aria-label="Reading minutes in each month">
            {r.timeline.map((d) => (
              <div
                key={d.key}
                className="replay-spark-col"
                title={`${monthText(d.key)}: ${nf(d.value)} logged minutes`}
              >
                <span className="replay-spark-value">{d.value ? nf(d.value) : ""}</span>
                <div className="replay-spark-track">
                  <i
                    style={{
                      height: `${d.future ? 0 : Math.max(d.value ? 4 : 0, (d.value / sparkMax) * 100)}%`,
                    }}
                  />
                </div>
                <small>{d.label}</small>
              </div>
            ))}
          </div>
          <Split
            items={[
              ["Busiest month", monthText(r.peakMonth.month)],
              ["Peak monthly time", hm(r.peakMonth.minutes)],
            ]}
          />
        </>
      ),
    },
  );

  const dayLines: Line[] = [
    ...dayLine("Most time", h.days.minutes, hm),
    ...dayLine("Most pages", h.days.pages, (n) => count(n, "page")),
    ...dayLine("Most sessions", h.days.sessions, (n) => count(n, "session")),
    ...dayLine("Most different books", h.days.books, (n) => count(n, "book")),
  ];
  if (h.days.weekday)
    dayLines.push({
      label: "Favorite day of the week",
      value: WEEKDAY_FULL[h.days.weekday.name],
      note: `${hm(h.days.weekday.minutes)} over the year`,
    });
  list.push(
    dayLines.length > 0 && {
      id: "days",
      tag: "Red-letter days",
      title: "Your biggest reading days",
      theme: "gold",
      content: <Lines items={dayLines} />,
    },
  );

  const speeds: Record<string, number | null> = {
    reading: r.speed.reading.pagesPerHour,
    audiobook: r.speed.audiobook.pagesPerHour,
    read_listen: r.speed.read_listen.pagesPerHour,
  };
  list.push(
    r.minutes > 0 && {
      id: "modes",
      tag: "Three ways to read",
      title: "How you spent your story time",
      theme: "aurora",
      content: (
        <>
          <Pie
            label="Share of reading time by method"
            slices={r.mode.map((m) => ({
              id: m.id,
              label: METHOD[m.id],
              minutes: m.minutes,
              speed: speeds[m.id],
              paint: MODE_PAINT[m.id],
            }))}
          />
          <p className="replay-muted">
            Speed needs exact pages and minutes. Listening counts the same pages in print.
          </p>
        </>
      ),
    },
  );

  list.push(
    r.topClock != null && {
      id: "habits",
      tag: "Your reading clock",
      title: `You read most ${r.topClock.id === "night" ? "at night" : r.topClock.id === "midday" ? "at midday" : `in the ${r.topClock.label.toLowerCase()}`}`,
      theme: "night",
      content: (
        <>
          <Pie
            label="Share of reading time by time of day"
            slices={r.clock.map((c) => ({
              id: c.id,
              label: c.label,
              minutes: c.minutes,
              speed: c.pagesPerHour,
              paint: CLOCK_PAINT[c.id],
            }))}
          />
          <Split
            items={[
              ["Longest streak", count(r.bestStreak, "day")],
              ["Days you read", nf(r.activeDays)],
            ]}
          />
          <p className="replay-muted">
            Speed belongs to the time a session started.
            {r.unknownClockMinutes > 0 &&
              ` ${hm(r.unknownClockMinutes)} had no start time and is left out.`}
          </p>
        </>
      ),
    },
  );

  list.push(
    r.topBooks.length > 0 && {
      id: "books",
      tag: "Between the covers",
      title: "The books you spent time with",
      theme: "sage",
      content: (
        <div className="replay-shelves">
          <section>
            <h3>Most time</h3>
            <div className="replay-book-grid">
              {r.topBooks.slice(0, 3).map((x, i) => (
                <BookTile
                  key={x.book.id ?? i}
                  book={x.book}
                  rank={`#${i + 1}`}
                  note={hm(x.minutes)}
                />
              ))}
            </div>
          </section>
          <section>
            <h3>Most separate sittings</h3>
            <div className="replay-book-grid">
              {h.mostSessions.map((x, i) => (
                <BookTile
                  key={x.book.id ?? i}
                  book={x.book}
                  rank={`#${i + 1}`}
                  note={count(x.sessions, "session")}
                />
              ))}
            </div>
          </section>
        </div>
      ),
    },
  );

  const lengthLines: Line[] = [
    ...coverLine("Shortest book", h.shortest, (n) => count(n, "page")),
    ...coverLine("Longest book", h.longest, (n) => count(n, "page")),
  ];
  if (h.averageLength != null)
    lengthLines.push({
      label: "Average length",
      value: count(Math.round(h.averageLength), "page"),
      note: `across ${count(h.lengthCount, "finished book")}`,
    });
  lengthLines.push(
    ...extremeLine("Fastest read", h.fastest, speedText),
    ...extremeLine("Slowest read", h.slowest, speedText),
  );
  list.push(
    lengthLines.length > 0 && {
      id: "lengths",
      tag: "By the page",
      title: "The long and short of it",
      theme: "ink",
      content: (
        <>
          <Lines items={lengthLines} />
          {h.fastest && (
            <p className="replay-muted">
              Fastest and slowest compare finished books with an hour or more of measured reading.
              Listening is left out.
            </p>
          )}
        </>
      ),
    },
  );

  const friendLines: Line[] = [];
  if (h.newAuthors?.length)
    friendLines.push({
      label: "New authors",
      value: nf(h.newAuthors.length),
      note: names(h.newAuthors),
    });
  if (h.rereads.length)
    friendLines.push({
      label: "Read again",
      value: count(h.rereads.length, "book"),
      note: titles(h.rereads),
    });
  if (h.series.length)
    friendLines.push({
      label: "Series finished",
      value: nf(h.series.length),
      note: names(h.series.map((s) => `${s.name} (${s.total} books)`)),
    });
  if (h.longestWait)
    friendLines.push({
      label: "Longest wait on your list",
      value: `${h.longestWait.approximate ? "About " : ""}${waitText(h.longestWait.days)}`,
      note: `${h.longestWait.book.title}, before you started it`,
    });
  list.push(
    friendLines.length > 0 && {
      id: "friends",
      tag: "On your shelves",
      title: "Old friends and new faces",
      theme: "coral",
      content: <Lines items={friendLines} />,
    },
  );

  const ratingLines: Line[] = [];
  if (r.averageRating != null)
    ratingLines.push({
      label: "Average rating",
      value: <Rating value={r.averageRating} />,
      note: `across ${count(r.ratingCount, "rated book")}`,
    });
  ratingLines.push(
    ...coverLine("Highest rated", h.highestRated, (n) => <Rating value={n} />),
    ...coverLine("Lowest rated", h.lowestRated, (n) => <Rating value={n} />),
  );
  const genreMax = Math.max(1, h.genres[0]?.value ?? 1);
  const byTime = r.genreBasis === "logged minutes";
  list.push(
    (h.genres.length > 0 || ratingLines.length > 0) && {
      id: "genres",
      tag: "Your world of books",
      title:
        h.genres[0] && h.genres[0].genre !== "Uncategorized"
          ? `You gravitated toward ${h.genres[0].genre}`
          : "What you made of them",
      theme: "violet",
      content: (
        <>
          <div className="replay-genre-list">
            {h.genres.map((g, i) => (
              <div key={g.genre} className="replay-genre-row">
                <span>{String(i + 1).padStart(2, "0")}</span>
                <strong>{g.genre}</strong>
                <i style={{ width: `${(g.value / genreMax) * 100}%` }} />
                <small>
                  {byTime ? hm(g.value) : `${nf(g.value)} finished`}
                  {g.averageRating != null && (
                    <>
                      {" · "}
                      <Rating value={g.averageRating} />
                    </>
                  )}
                </small>
              </div>
            ))}
          </div>
          {ratingLines.length > 0 && <Lines items={ratingLines} />}
          <p className="replay-muted">
            Genres are ranked by {r.genreBasis}, using each book&apos;s main genre. Ratings are
            averages of the books you finished.
          </p>
        </>
      ),
    },
  );

  if (circle) list.push(...circleCards(circle, year));

  list.push(
    r.finished.length > 0 && {
      id: "covers",
      tag: "The whole shelf",
      title: r.finished.length === 1 ? "The book you finished" : "Every book you finished",
      theme: "mint",
      content: (
        <>
          <WholeShelf key={year} books={r.finished.map((x) => x.book)} />
          {r.yearOnlyCount > 0 && (
            <p className="replay-muted">
              {r.yearOnlyCount === 1
                ? "1 finish has only a year, not an exact date."
                : `${nf(r.yearOnlyCount)} finishes have only a year, not an exact date.`}
            </p>
          )}
        </>
      ),
    },
  );

  list.push({
    id: "summary",
    tag: "Until next time",
    title: `Your ${year} at a glance`,
    theme: "night",
    content: (
      <dl className="replay-summary">
        {summary(r).map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    ),
  });

  return list.filter((card): card is Card => Boolean(card));
}

/** The large faint mark behind every card. */
export const ReplayMark = () => (
  <div className="replay-story-decoration" aria-hidden="true">
    <Icon name="replay" />
  </div>
);
