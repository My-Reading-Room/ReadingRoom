import type { Metadata } from "next";
import Link from "next/link";

import { getWelcomeData } from "@/data/welcome";
import { Icon } from "@/components/Icon";

import { AnnualGoalForm, DailyGoalForm } from "../insights/GoalForms";

export const metadata: Metadata = { title: "Getting started" };

function Step({
  done,
  title,
  optional = false,
  children,
}: {
  done: boolean;
  title: string;
  optional?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className={`card welcome-step ${done ? "done" : ""}`}>
      <h2 className="section-title">
        <span className="welcome-check" role="img" aria-label={done ? "Done:" : "To do:"}>
          {done ? <Icon name="finished" className="tinted" /> : "○"}
        </span>{" "}
        {title}
        {optional && <span className="tiny"> · optional</span>}
      </h2>
      {children}
    </section>
  );
}

/**
 * Getting started, on one page (Cy's PR #51 welcome tour, reworked). Steps can
 * be done in any order, and each ticks itself off from the reader's real data;
 * nothing about onboarding is stored. New readers land here while their
 * library is empty; Settings links back to it.
 */
export default async function WelcomePage() {
  const data = await getWelcomeData();
  const steps = [data.goalsSet, data.bookCount > 0, data.sessionCount > 0];
  const done = steps.filter(Boolean).length;
  const allDone = done === steps.length;
  return (
    <>
      <h1 className="page-title">Welcome, {data.name}</h1>
      <p className="hand-note welcome-note">A few small things and the room is yours.</p>
      <p className="subtitle">
        Do them in any order. Each one ticks itself off when it&apos;s done, and you can come back
        here any time from Settings. <Link href="/today">Skip this and go to Today</Link>.
      </p>
      <p className="welcome-progress" role="status">
        {allDone ? (
          <>
            You&apos;re all set. <Link href="/today">Go to Today →</Link>
          </>
        ) : (
          `${done} of ${steps.length} done`
        )}
      </p>

      <Step done={data.goalsSet} title="Set your reading goals">
        <p className="section-sub">
          How many books you&apos;d like to finish in {data.year}, and how long you&apos;d like to
          read each day. Change them any time on Insights.
        </p>
        <div className="welcome-goals">
          <AnnualGoalForm year={data.year} target={data.booksTarget} />
          <DailyGoalForm target={data.dailyMinutes} />
        </div>
      </Step>

      <Step done={data.bookCount > 0} title="Bring your books">
        <p className="section-sub">
          {data.bookCount > 0
            ? `You have ${data.bookCount} ${data.bookCount === 1 ? "book" : "books"} in your library.`
            : "Import your Goodreads library, or add books one at a time."}
        </p>
        <p className="tiny">
          From Goodreads: My Books → Import and export → Export library, then upload the CSV.
          You&apos;ll see every row before anything is added.
        </p>
        <div className="toolbar">
          <Link className="btn primary" href="/books/add?section=import">
            Import from Goodreads
          </Link>
          <Link className="btn" href="/books/add">
            Add a book
          </Link>
        </div>
      </Step>

      <Step done={data.sessionCount > 0} title="Log your first reading session">
        <p className="section-sub">
          Record how long you read and how far you got: pages, a percentage, or just the time.
          {data.bookCount === 0 && " Add a book first."}
        </p>
        <div className="toolbar">
          <Link className="btn" href="/log">
            Log reading
          </Link>
        </div>
      </Step>

      <Step done={data.friendCount > 0} title="Add a friend" optional>
        <p className="section-sub">
          Add a friend by email or with a friend code in Settings. Once you&apos;re friends you can
          see each other&apos;s reading, like and comment, start groups and challenge each other.
        </p>
        <div className="toolbar">
          <Link className="btn" href="/settings#friends">
            Add a friend
          </Link>
          {data.friendCount > 0 && (
            <>
              <Link className="btn" href="/groups">
                Groups
              </Link>
              <Link className="btn" href="/friends/challenges">
                Challenges
              </Link>
            </>
          )}
        </div>
      </Step>

      <section className="card">
        <h2 className="section-title">Who sees what</h2>
        <ul className="welcome-privacy">
          <li>
            <strong>Your library, sessions and ratings:</strong> you, and friends who accepted a
            request (read-only).
          </li>
          <li>
            <strong>Notes:</strong> only you.
          </li>
          <li>
            <strong>Reviews:</strong> only you, unless you share one with friends.
          </li>
          <li>
            <strong>Groups:</strong> members see your reading activity (books, dates, minutes), not
            your library or notes.
          </li>
          <li>
            <strong>Challenges:</strong> only the two people in them.
          </li>
        </ul>
      </section>
      {!allDone && (
        <p className="welcome-skip">
          <Link href="/insights">Skip for now and go to the app →</Link>
        </p>
      )}
    </>
  );
}
