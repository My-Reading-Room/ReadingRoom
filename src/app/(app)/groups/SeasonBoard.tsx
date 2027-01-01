import Link from "next/link";

import { Avatar } from "@/components/Avatar";
import { formatDate } from "@/lib/book-display";
import { LOCK_DAYS, pointsText, REASONS, SCORING, type Standing } from "@/lib/season";

const ORDINAL = ["1st", "2nd", "3rd"];
const pointsLabel = (n: number) => `${pointsText(n)} ${n === 1 ? "point" : "points"}`;

/** The top three on painted steps, then everyone in order. Each name opens their points. */
export function SeasonBoard({
  standings,
  viewerId,
  hrefFor,
}: {
  standings: Standing[];
  viewerId: string;
  hrefFor: (userId: string) => string;
}) {
  const podium = standings.filter((s) => s.points > 0 && s.rank <= 3).slice(0, 3);
  const label = (s: Standing) => (s.userId === viewerId ? "You" : s.name);
  return (
    <>
      {podium.length > 0 && (
        <ol className="podium" aria-label="Top three">
          {podium.map((s, i) => (
            <li key={s.userId} className={`podium-spot spot-${i + 1}`}>
              <Link href={hrefFor(s.userId)}>
                <Avatar name={s.name} avatar={s.avatar} size={56} />
                <strong className="podium-name">{label(s)}</strong>
                <span className={`podium-step place-${s.rank}`}>
                  <span className="podium-place">{ORDINAL[s.rank - 1]}</span>
                  <span>{pointsText(s.points)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
      <ol className="season-ranks" aria-label="Everyone playing">
        {standings.map((s) => (
          <li key={s.userId}>
            <Link href={hrefFor(s.userId)} className={s.userId === viewerId ? "is-me" : undefined}>
              <span className="season-rank">{s.rank}</span>
              <Avatar name={s.name} avatar={s.avatar} size={36} />
              <span className="season-name">{label(s)}</span>
              <span className="season-points">{pointsLabel(s.points)}</span>
            </Link>
          </li>
        ))}
      </ol>
      <p className="season-note">Choose a name to see where their points come from.</p>
    </>
  );
}

const SHOWN = 100;

/** One player's points: totals by reason, then every line, newest day first. */
export function PlayerPoints({
  player,
  isMe,
  allHref,
}: {
  player: Standing;
  isMe: boolean;
  /** Set when only the newest lines should show, with a link to the rest. */
  allHref: string | null;
}) {
  const lines = allHref ? player.lines.slice(0, SHOWN) : player.lines;
  const days = new Map<string, typeof lines>();
  for (const l of lines) days.set(l.date, [...(days.get(l.date) ?? []), l]);
  return (
    <>
      <div className="season-player">
        <Avatar name={player.name} avatar={player.avatar} size={56} />
        <div>
          <h2>{isMe ? "Your points" : player.name}</h2>
          <p>
            {pointsLabel(player.points)}, place {player.rank}
          </p>
        </div>
      </div>
      {player.byReason.length ? (
        <dl className="season-reasons">
          {player.byReason.map((r) => (
            <div key={r.reason}>
              <dt>
                {REASONS[r.reason]} <span className="season-count">×{r.count}</span>
              </dt>
              <dd>{pointsText(r.points)}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="season-note">No points yet.</p>
      )}
      {[...days].map(([date, rows]) => (
        <section key={date} className="season-day">
          <h3>{formatDate(date)}</h3>
          <ul>
            {rows.map((l, i) => (
              <li key={i}>
                <span>
                  <strong>{REASONS[l.reason]}:</strong> {l.detail}
                </span>
                <span className="season-plus">+{pointsText(l.points)}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {allHref && player.lines.length > SHOWN && (
        <Link className="btn-link" href={allHref}>
          Show all {player.lines.length} entries
        </Link>
      )}
    </>
  );
}

/** The rules, written from the same numbers that score them. */
export function SeasonRules() {
  const s = SCORING;
  return (
    <details className="season-rules">
      <summary>How points work</summary>
      <ul>
        <li>Reading: {s.readingPage} a page (print or e-book). Log pages, not just minutes.</li>
        <li>Audiobooks: {s.audiobookMinute} a minute, as logged.</li>
        <li>Reading and listening together: {s.readListenPage} a page.</li>
        <li>
          Finishing a book: {s.finish}, plus {s.finishPer100Pages} for every 100 pages.
        </li>
        <li>Group pick: {s.groupPick} more for finishing the pick during its month.</li>
        <li>
          Power session: {s.powerSession} for reading or listening {s.powerSessionMinutes} minutes
          or more in one sitting.
        </li>
        <li>
          Daily streak: {s.streakStep} on the first day, then {s.streakCap} for every day in a row.
        </li>
        <li>Perfect month: {s.perfectMonth} for reading every day of a month.</li>
        <li>
          Only reading dated inside the season counts. Each month locks {LOCK_DAYS} days after it
          ends, so log or fix anything by then.
        </li>
      </ul>
    </details>
  );
}
