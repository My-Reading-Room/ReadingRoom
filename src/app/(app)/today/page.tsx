import type { Metadata } from "next";
import Link from "next/link";

import { BookCover } from "@/components/BookCover";
import { getInsightsData } from "@/data/insights";
import { getFriendUpdates } from "@/data/today";
import { dailyGoalForYear } from "@/lib/insights-period";
import { completedBooksInYear } from "@/lib/reading-history";
import { dailyReadingGoalStats } from "@/lib/reading-metrics";
import {
  booksYearLines,
  currentBooks,
  friendUpdateLines,
  GOAL_MET_NOTE,
  hoursLeft,
  hoursLeftText,
  todayHeadline,
  weekStack,
} from "@/lib/today";
import { anchoredGoalHistory, profileTrackingStart } from "@/lib/tracking-start";
import type { ReadingSession, UserBook } from "@/lib/types";
import { localSurroundings, localToday } from "@/utils/local-today";

import { TodayScene } from "@/components/TodayScene";
import { WeekStack } from "./WeekStack";

export const metadata: Metadata = { title: "Today" };

/**
 * The page the app opens on: the book to pick up, today's goal, this week's
 * stack, the yearly goal and friends' latest updates. All numbers come from the same
 * functions as Insights; lines without real data are left out, never guessed.
 */
export default async function TodayPage() {
  const today = await localToday();
  const { time: part, season } = await localSurroundings();
  const [data, friends] = await Promise.all([getInsightsData(), getFriendUpdates(today)]);
  const year = Number(today.slice(0, 4));
  const trackingStart = profileTrackingStart(data.profile);
  const goal = dailyReadingGoalStats(data.sessions, {
    targetMinutes: dailyGoalForYear(data.goals, year),
    goalHistory: anchoredGoalHistory(
      data.goalHistory,
      trackingStart,
      data.profile?.tracking_start_goal_minutes,
    ),
    today,
    activeFrom: trackingStart,
  });

  const [book, also] = currentBooks(data.books, data.sessions);
  const headline = todayHeadline({
    minutesToday: goal.todayMinutes,
    target: goal.targetMinutes,
    bookTitle: book?.title ?? null,
    part,
  });
  const week = weekStack(data.sessions, today, trackingStart);
  const titles = new Map(data.books.map((b) => [b.id, b.title]));
  const booksGoal = Number(data.goals.find((g) => Number(g.year) === year)?.books_target) || 12;
  const yearLines = booksYearLines(completedBooksInYear(data.books, year).length, booksGoal);
  const suggestions = book
    ? []
    : data.books
        .filter((b) => b.status === "tbr")
        .sort((a, b) => (a.shelf_order || 0) - (b.shelf_order || 0))
        .slice(0, 4);

  return (
    <div className="today">
      <section className="today-hero" aria-labelledby="today-title">
        {book && (
          <Link
            href={`/books/${book.id}`}
            className="today-cover"
            aria-label={`Open ${book.title}`}
          >
            <BookCover title={book.title} author={book.author} coverUrl={book.cover_url} />
          </Link>
        )}
        <div className="today-main">
          <h1 id="today-title" className="today-title">
            {"text" in headline ? (
              headline.text
            ) : (
              <>
                {headline.before}
                <em>{headline.title}</em>
                {headline.after}
              </>
            )}
          </h1>
          {book ? (
            <BookProgress book={book} sessions={data.sessions} />
          ) : (
            <Suggestions books={suggestions} />
          )}
        </div>
        <div className={goal.metToday ? "today-goal is-met" : "today-goal"}>
          <TodayScene
            part={part}
            season={season}
            minutes={goal.todayMinutes}
            target={goal.targetMinutes}
          />
          <p className="hand-note">
            {goal.metToday ? (
              <>
                {goal.todayMinutes} minutes read
                <br />
                {GOAL_MET_NOTE[part]}
              </>
            ) : (
              <>
                {goal.todayMinutes} of {goal.targetMinutes}
                <br />
                minutes read
              </>
            )}
          </p>
        </div>
      </section>

      <section className="today-lower">
        <WeekStack {...week} titles={titles} target={goal.targetMinutes} />
        <aside className="today-side" aria-label="More for today">
          {also && <AlsoOpen book={also} sessions={data.sessions} />}
          <div className="today-side-item">
            <h2>{yearLines.title}</h2>
            <p>{yearLines.note}</p>
          </div>
          {friends.length > 0 && (
            <div className="today-side-item">
              <h2>From your friends</h2>
              <ul className="today-friends">
                {friends.map((update) => {
                  const { line, when } = friendUpdateLines(update, today);
                  return (
                    <li key={update.id}>
                      <p className="hand-note today-friend">{line}</p>
                      <p>{when}</p>
                    </li>
                  );
                })}
              </ul>
              <Link className="btn-link" href="/friends">
                See all activity
              </Link>
            </div>
          )}
        </aside>
      </section>
    </div>
  );
}

/** Page, percent, painted progress, hours left (only with measured speed) and the two actions. */
function BookProgress({ book, sessions }: { book: UserBook; sessions: ReadingSession[] }) {
  const total = Number(book.page_count) || 0;
  const page = Number(book.current_page) || 0;
  const percent = total ? Math.min(100, Math.round((page / total) * 100)) : null;
  const hours = hoursLeft(book, sessions);
  return (
    <div className="today-progress">
      {percent != null ? (
        <>
          <div className="today-progress-line">
            <span>
              <strong>Page {page}</strong> of {total}
            </span>
            <strong>{percent}%</strong>
          </div>
          <div
            className="paint-track"
            role="progressbar"
            aria-label={`${book.title} progress`}
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className="paint-fill" style={{ width: `${percent}%` }} />
          </div>
        </>
      ) : (
        page > 0 && (
          <p className="today-progress-line">
            <strong>Page {page}</strong>
          </p>
        )
      )}
      {hours != null && <p className="today-muted">{hoursLeftText(hours)}</p>}
      <div className="today-actions">
        <Link className="btn-paint" href={`/log/timer?book=${book.id}`}>
          Start reading
        </Link>
        <Link className="btn-link" href={`/log?book=${book.id}`}>
          Log pages
        </Link>
      </div>
    </div>
  );
}

/** No book being read: a few from the want-to-read list, or a way to add one. */
function Suggestions({ books }: { books: UserBook[] }) {
  if (!books.length) {
    return (
      <div className="today-actions">
        <Link className="btn-paint" href="/books/add">
          Add a book
        </Link>
      </div>
    );
  }
  return (
    <div className="today-suggest">
      <p className="today-muted">From your want-to-read list:</p>
      <ul>
        {books.map((b) => (
          <li key={b.id}>
            <Link
              href={`/books/${b.id}`}
              aria-label={`${b.title}${b.author ? ` by ${b.author}` : ""}`}
            >
              <BookCover title={b.title} author={b.author} coverUrl={b.cover_url} />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The second book being read, with how it was last read and how far along it is. */
function AlsoOpen({ book, sessions }: { book: UserBook; sessions: ReadingSession[] }) {
  const last = sessions
    .filter((s) => s.user_book_id === book.id)
    .sort((a, b) => String(b.session_date).localeCompare(String(a.session_date)))[0];
  const listening = last?.activity_mode === "audiobook";
  const total = Number(book.page_count) || 0;
  const percent = total ? Math.round(((Number(book.current_page) || 0) / total) * 100) : null;
  const how = listening
    ? "Audiobook"
    : last?.activity_mode === "read_listen"
      ? "Reading and listening"
      : "Reading";
  return (
    <div className="today-also">
      <Link
        href={`/books/${book.id}`}
        className="today-also-cover"
        aria-label={`Open ${book.title}`}
      >
        <BookCover title={book.title} author={book.author} coverUrl={book.cover_url} />
      </Link>
      <div>
        <h2>Also open: {book.title}</h2>
        <p className="today-muted">
          {how}
          {percent != null ? `, ${percent}% through` : ""}
        </p>
        <Link className="btn-link" href={`/log?book=${book.id}`}>
          {listening ? "Keep listening" : "Keep reading"}
        </Link>
      </div>
    </div>
  );
}
