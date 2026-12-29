import Link from "next/link";

import { shortDuration, type WeekDay } from "@/lib/today";

/** Book colours in the stack, most-read first (gold, then teal, as in the design). */
export const STACK_COLORS = [
  "var(--color-accent)",
  "var(--color-teal)",
  "var(--color-primary)",
  "var(--color-wood)",
  "var(--color-line-soft)",
  "var(--color-muted)",
];
const DAY_NAMES: Record<string, string> = {
  Sun: "Sunday",
  Mon: "Monday",
  Tue: "Tuesday",
  Wed: "Wednesday",
  Thu: "Thursday",
  Fri: "Friday",
  Sat: "Saturday",
};

/**
 * This week's minutes as painted bars stacked by book on a little shelf, with
 * the daily goal as a dashed line. Every value is also written as text, and a
 * hidden list gives screen readers the same numbers per day and book.
 */
export function WeekStack({
  days,
  bookOrder,
  titles,
  target,
  minutes,
  pages,
}: {
  days: WeekDay[];
  bookOrder: string[];
  titles: Map<string, string>;
  target: number;
  minutes: number;
  pages: number;
}) {
  const top = Math.max(target * 1.4, ...days.map((d) => d.minutes), 1);
  const px = (m: number) => Math.round((m / top) * 200);
  const color = (id: string) => STACK_COLORS[bookOrder.indexOf(id) % STACK_COLORS.length];
  const shownBooks = bookOrder.slice(0, STACK_COLORS.length);

  return (
    <figure className="week-stack">
      <figcaption className="week-stack-head">
        <h2>This week’s stack</h2>
        <p>
          {shortDuration(minutes)}
          {pages > 0 ? ` and ${pages} ${pages === 1 ? "page" : "pages"}` : ""} so far
        </p>
      </figcaption>
      <ul className="sr-only">
        {days
          .filter((d) => !d.future)
          .map((d) => (
            <li key={d.date}>
              {DAY_NAMES[d.label] ?? d.label}
              {d.isToday ? " (today)" : ""}: {d.minutes} minutes
              {d.segments.length > 1 &&
                ` (${d.segments.map((s) => `${titles.get(s.bookId)} ${s.minutes}`).join(", ")})`}
            </li>
          ))}
      </ul>
      <div className="week-stack-scroll">
        <div className="week-stack-chart" aria-hidden="true">
          <div className="week-stack-goal" style={{ bottom: 46 + px(target) }}>
            <span>{target} minute goal</span>
          </div>
          <div className="week-stack-bars">
            {days.map((d) => (
              <div key={d.date} className="week-stack-day">
                {d.minutes > 0 && !(d.isToday && d.minutes < target) && (
                  <span className="week-stack-value">{shortDuration(d.minutes)}</span>
                )}
                {d.isToday && d.minutes < target && (
                  <div
                    className="week-stack-togo"
                    style={{ height: Math.max(28, px(target - d.minutes)) }}
                  >
                    {target - d.minutes}m to go
                  </div>
                )}
                {[...d.segments].reverse().map((s, i, all) => {
                  // Today's unfinished bar carries its own total, like the design.
                  const label = d.isToday && d.minutes < target && i === all.length - 1;
                  return (
                    <div
                      key={s.bookId}
                      className="week-stack-seg"
                      style={
                        {
                          "--seg": color(s.bookId),
                          height: Math.max(label ? 26 : 6, px(s.minutes)),
                          color:
                            bookOrder.indexOf(s.bookId) === 0
                              ? "var(--color-ink-on-gold)"
                              : "var(--color-cream)",
                          // Lower books sit a touch wider, like a real stack.
                          width: `${100 - (d.segments.length - 1 - i) * 3}%`,
                        } as React.CSSProperties
                      }
                    >
                      {label && <span>{shortDuration(d.minutes)}</span>}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          <div className="week-stack-plank" />
          <div className="week-stack-labels">
            {days.map((d) =>
              d.isToday ? <strong key={d.date}>Today</strong> : <span key={d.date}>{d.label}</span>,
            )}
          </div>
        </div>
      </div>
      <div className="week-stack-legend">
        {shownBooks.map((id) => (
          <span key={id}>
            <span
              className="week-stack-swatch"
              style={{ background: color(id) }}
              aria-hidden="true"
            />
            {titles.get(id) ?? "A book"}
          </span>
        ))}
        <Link className="btn-link" href="/insights">
          Look closer
        </Link>
      </div>
    </figure>
  );
}
