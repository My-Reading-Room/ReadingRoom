import Link from "next/link";

import { BookCover } from "@/components/BookCover";
import type { InsightsData } from "@/data/insights";
import { addDays, periodSpec, type PeriodSpec } from "@/lib/insights-period";
import { firstReadingDay, type BriefKind } from "@/lib/replay-brief";
import { replaySeenKey } from "@/lib/replay-ready";
import { shortDuration } from "@/lib/today";
import { profileTrackingStart } from "@/lib/tracking-start";
import type { BookInput, IsoDate } from "@/lib/types";

import { MarkReplaySeen } from "./replay/MarkReplaySeen";
import type { Brief } from "./replay/model";

const dayText = (date: IsoDate, kind: BriefKind) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    ...(kind === "week" ? { weekday: "long" } : { month: "long", day: "numeric" }),
  });

const Cover = ({ book }: { book: BookInput }) => (
  <BookCover title={book.title || "A good book"} coverUrl={book.cover_url} />
);

/** Steps through weeks or months, from the first one with reading up to now. */
export function PeriodPager({
  data,
  today,
  kind,
  spec,
  update,
}: {
  data: InsightsData;
  today: IsoDate;
  kind: BriefKind;
  spec: PeriodSpec;
  update: (changes: { end: string }) => void;
}) {
  const first = firstReadingDay(data.sessions, profileTrackingStart(data.profile));
  // The header above has the full dates; short ones keep the buttons on one line.
  const name =
    spec.end >= today
      ? `This ${kind}`
      : kind === "week"
        ? spec.label.replace(/, \d{4}/g, "")
        : spec.label;
  const later = periodSpec(kind, addDays(spec.end, 1), spec.year).end;
  return (
    <div className="recap-pager" role="group" aria-label={`Choose a ${kind}`}>
      <button
        type="button"
        className="btn-link"
        aria-label={`Earlier ${kind}`}
        disabled={!first || first >= spec.start}
        onClick={() => update({ end: addDays(spec.start, -1) })}
      >
        ← Earlier
      </button>
      <strong aria-live="polite">{name}</strong>
      <button
        type="button"
        className="btn-link"
        aria-label={`Later ${kind}`}
        disabled={spec.end >= today}
        // The running week or month is the default, so it needs no date.
        onClick={() => update({ end: later < today ? later : "" })}
      >
        Later →
      </button>
    </div>
  );
}

/**
 * What the recap adds under the overview's own numbers: the books finished, the
 * books that took the most time, and a few closing facts. Owner only, and
 * anything without real data is left out.
 */
export function PeriodRecap({
  recap,
  kind,
  ownerId,
}: {
  recap: Brief;
  kind: BriefKind;
  ownerId: string;
}) {
  const week = kind === "week";
  const { period } = recap;
  const finishedIds = new Set(recap.finished.map((x) => String(x.book.id)));
  const top = recap.topBooks.slice(0, week ? 1 : 3);
  // A week's one book already says it was finished, so its cover isn't shown twice.
  const finished = week
    ? recap.finished.filter((x) => String(x.book.id) !== String(top[0]?.book.id))
    : recap.finished;

  const lines: [string, string][] = [];
  if (recap.peakDay)
    lines.push([
      "Biggest day",
      `${dayText(recap.peakDay.date, kind)}, ${shortDuration(recap.peakDay.minutes)}`,
    ]);
  if (!week && recap.topGenre) lines.push(["Top genre", recap.topGenre]);
  if (recap.yearGoal)
    lines.push([
      `${period.year} reading goal`,
      `${recap.yearGoal.done} of ${recap.yearGoal.target} books by month's end`,
    ]);
  if (recap.comparison) lines.push([recap.comparison.label, recap.comparison.value]);

  return (
    <>
      {/* Opening a finished period settles its note on Today. */}
      {period.full && <MarkReplaySeen replayKey={replaySeenKey(ownerId, kind, period.end)} />}
      {(top.length > 0 || finished.length > 0 || lines.length > 0) && (
        <section className="recap" aria-label={week ? "The week's books" : "The month's books"}>
          {top.length > 0 && (
            <div>
              <h2>{week ? "Your book of the week" : "Most time spent with"}</h2>
              <ol className="recap-books">
                {top.map(({ book, minutes }) => (
                  <li key={book.id}>
                    <Cover book={book} />
                    <div>
                      <strong>{book.title}</strong>
                      <span>
                        {shortDuration(minutes)}
                        {recap.minutes > 0 &&
                          `, ${Math.round((100 * minutes) / recap.minutes)}% of your time`}
                        {finishedIds.has(String(book.id)) && ", finished"}
                      </span>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          )}
          {lines.length > 0 && (
            <div>
              <h2>{week ? "The week in brief" : "The month in brief"}</h2>
              <dl className="recap-lines">
                {lines.map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
          {finished.length > 0 && (
            <div className="recap-finished">
              <h2>{week && top.length ? "Also finished" : "Books you finished"}</h2>
              <ul className="recap-covers">
                {finished.map(({ book }, i) => (
                  <li key={book.id ?? i}>
                    <Link href={`/books/${book.id}`} aria-label={book.title ?? undefined}>
                      <Cover book={book} />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </>
  );
}
