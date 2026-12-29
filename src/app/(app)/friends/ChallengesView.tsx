import Link from "next/link";

import type { ChallengeView } from "@/data/challenges";
import { formatDate } from "@/lib/book-display";
import { challengeTitle, type Side } from "@/lib/challenges";
import { Icon } from "@/components/Icon";

import { ChallengeForm, EndChallengeButton } from "./ChallengeForms";

function Progress({ percent }: { percent: number }) {
  return (
    <div className="challenge-bar" aria-hidden="true">
      <span style={{ width: `${Math.max(0, Math.min(100, percent))}%` }} />
    </div>
  );
}

function SideRow({
  who,
  side,
  target,
  isMe,
  visible,
}: {
  who: string;
  side: Side;
  target: number | null;
  isMe: boolean;
  visible: boolean;
}) {
  let percent = 0;
  let label: React.ReactNode;
  if (!visible) {
    label = "Progress hidden: you're no longer friends";
  } else if (side.kind === "books_per_year") {
    percent = target ? (side.count / target) * 100 : 0;
    label = side.reachedOn
      ? `Reached ${target} on ${formatDate(side.reachedOn)}`
      : `${side.count} of ${target} ${target === 1 ? "book" : "books"}`;
  } else if (!side.inLibrary) {
    label = isMe ? (
      <>
        Not in your library yet · <Link href="/books/add">Add it</Link>
      </>
    ) : (
      "Hasn't added the book yet"
    );
  } else if (side.finishedOn) {
    percent = 100;
    label = `Finished ${formatDate(side.finishedOn)}`;
  } else if (side.finishedBefore) {
    label = isMe ? (
      <>
        Finished before the challenge; start a reread to race ·{" "}
        <Link href={`/books/${side.bookId}`}>Open book</Link>
      </>
    ) : (
      "Finished before the challenge; hasn't started a reread"
    );
  } else if (side.percent === null) {
    label = "Reading (no page count to measure)";
  } else {
    percent = side.percent;
    label = side.percent ? `${side.percent}% read` : "Not started";
  }
  return (
    <div className="challenge-side">
      <div className="toolbar space">
        <strong>{who}</strong>
        <span className="tiny">{label}</span>
      </div>
      <Progress percent={percent} />
    </div>
  );
}

function statusLine(c: ChallengeView, me: string) {
  const { winner, over } = c.standings;
  if (winner === "me") return "You won!";
  if (winner === "them") return `${c.opponentName} won`;
  if (winner === "tie") return "It's a tie";
  if (c.ended_at) return `Ended by ${c.ended_by === me ? "you" : c.opponentName}`;
  if (over) return `Ended: nobody reached ${c.target}`;
  return `Started ${formatDate(c.start_date)}`;
}

/** Your challenges with friends, and a form to start one. */
export function ChallengesView({
  challenges,
  friends,
  books,
  viewerId,
  thisYear,
}: {
  challenges: ChallengeView[];
  friends: { id: string; name: string }[];
  books: { id: string; title: string; author: string | null; status: string | null }[];
  viewerId: string;
  thisYear: number;
}) {
  const open = challenges.filter((c) => !c.standings.over);
  const done = challenges.filter((c) => c.standings.over);
  const card = (c: ChallengeView) => (
    <article key={c.id} className="card challenge-card">
      <div className="toolbar space">
        <div>
          <h3 className="section-title">
            {c.standings.winner === "me" && <Icon name="trophy" className="tinted" />}{" "}
            {challengeTitle(c)}
          </h3>
          <p className="tiny">
            With {c.opponentName}
            {c.kind === "same_book" && c.book_author ? ` · ${c.book_author}` : ""} ·{" "}
            {statusLine(c, viewerId)}
          </p>
        </div>
        {!c.ended_at && <EndChallengeButton id={c.id} archive={c.standings.over} />}
      </div>
      <SideRow who="You" side={c.standings.me} target={c.target} isMe visible />
      <SideRow
        who={c.opponentName}
        side={c.standings.them}
        target={c.target}
        isMe={false}
        visible={c.opponentVisible}
      />
    </article>
  );
  return (
    <>
      <p className="subtitle">
        Race a friend to a number of books this year, or to the end of the same book. Progress comes
        from what you each log, so there&apos;s nothing extra to update.
      </p>
      <section className="card">
        <h2 className="section-title">Start a challenge</h2>
        <ChallengeForm friends={friends} books={books} thisYear={thisYear} />
      </section>
      {open.length === 0 && done.length === 0 && (
        <div className="card feed-empty">
          <strong>No challenges yet</strong>
          <p>Start one above. Your friend sees it straight away.</p>
        </div>
      )}
      {open.length > 0 && (
        <>
          <h2 className="section-title">In progress</h2>
          {open.map(card)}
        </>
      )}
      {done.length > 0 && (
        <>
          <h2 className="section-title">Finished</h2>
          {done.map(card)}
        </>
      )}
    </>
  );
}
