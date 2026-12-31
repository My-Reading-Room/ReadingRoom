"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import type { InsightsData } from "@/data/insights";
import type { ReplayCircle } from "@/lib/replay-circle";
import type { IsoDate } from "@/lib/types";

import { ReplayMark, replayCards, replayShareText } from "./cards";
import { replayModel } from "./model";

/**
 * A year's Replay as a deck of story cards. The current year counts up to today;
 * a finished year is fixed to January 1 – December 31 and stays readable.
 */
export function ReplayView({
  data,
  today,
  year,
  years,
  yearHref,
  readerName,
  circle = null,
  nav,
}: {
  data: InsightsData;
  today: IsoDate;
  year: number;
  /** Every year with a Replay, newest first; a picker appears once there are two. */
  years: number[];
  /** Address of a year's Replay, up to the year itself. */
  yearHref: string;
  readerName?: string;
  /** Numbers for the friend cards; only ever the signed-in reader's own circle. */
  circle?: ReplayCircle | null;
  /** Section links shown under the title on /insights/replay (not in a friend's room). */
  nav?: React.ReactNode;
}) {
  const [slide, setSlide] = useState(0);
  const [copied, setCopied] = useState<string | null>(null);
  const recap = useMemo(() => replayModel(data, today, year), [data, today, year]);
  const set = useMemo(() => replayCards(recap, circle), [recap, circle]);
  const index = Math.min(slide, set.length - 1);
  const item = set[index];
  const { full, label } = recap.period;
  const deck = useRef<HTMLDivElement>(null);

  // Part-way down a long card, the next one opens at its top. The buttons are
  // already pinned there, so they don't move. Before paint, so nothing jumps.
  useLayoutEffect(() => {
    if (deck.current && deck.current.getBoundingClientRect().top < 0)
      deck.current.scrollIntoView({ block: "start", behavior: "instant" });
  }, [index]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Arrow keys belong to form fields while typing.
      if (e.target instanceof Element && e.target.closest("input,select,textarea")) return;
      if (e.key === "ArrowRight") setSlide((s) => Math.min(set.length - 1, s + 1));
      else if (e.key === "ArrowLeft") setSlide((s) => Math.max(0, s - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [set.length]);

  return (
    <section className="replay-page" aria-label="Reading Replay">
      <div className="replay-page-head">
        <div>
          <div className="eyebrow">
            A little story about {readerName ? `${readerName}'s` : "your"} stories
          </div>
          <h1 className="page-title">Reading Replay</h1>
          <p className="subtitle">
            {readerName ? "A" : "Your"} year in books, told in numbers, habits and stories.
          </p>
        </div>
        {data.editable && (
          <button
            className="btn replay-copy-btn"
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(replayShareText(recap));
                setCopied("Recap summary copied. You choose if and where to share it.");
              } catch {
                setCopied("Unable to copy automatically. Try a secure browser connection.");
              }
            }}
          >
            Copy recap summary
          </button>
        )}
      </div>
      {nav}
      {copied && (
        <div className="notice replay-copied" role="status">
          {copied}
        </div>
      )}
      {years.length > 1 && (
        <nav className="insights-nav replay-years" aria-label="Replay years">
          {years.map((y) => (
            <Link key={y} href={`${yearHref}${y}`} aria-current={y === year ? "page" : undefined}>
              {y}
            </Link>
          ))}
        </nav>
      )}
      <p className="insights-sub replay-period">
        {full
          ? `${label}, from January 1 to December 31. This year is complete.`
          : `${label} so far, from January 1 to today. It closes after December 31 and stays here to look back on.`}
      </p>
      {!recap.hasAnyData && (
        <div className="replay-empty-banner">
          No reading sessions or finished books are recorded for {label}.
        </div>
      )}
      <div className="replay-deck" ref={deck}>
        <div className="replay-slide-nav">
          <button
            type="button"
            className="btn"
            disabled={index === 0}
            onClick={() => setSlide(index - 1)}
          >
            ← Previous
          </button>
          <div className="replay-dots" role="group" aria-label="Choose recap card">
            {set.map((s, i) => (
              <button
                key={s.id}
                type="button"
                className={i === index ? "active" : ""}
                aria-label={`Card ${i + 1}: ${s.tag}`}
                aria-current={i === index ? "true" : "false"}
                onClick={() => setSlide(i)}
              />
            ))}
          </div>
          {index === set.length - 1 ? (
            // The last card ends the story: back to Today.
            <Link className="btn primary" href="/today">
              Finish
            </Link>
          ) : (
            <button type="button" className="btn primary" onClick={() => setSlide(index + 1)}>
              Next →
            </button>
          )}
        </div>
        <div className="replay-progress">
          <div className="replay-progress-caption">
            <span>
              Card {index + 1} of {set.length}
            </span>
            <span>{full ? "Complete year" : "Year so far"}</span>
          </div>
          <div className="replay-progress-rail">
            <i style={{ width: `${((index + 1) / set.length) * 100}%` }} />
          </div>
        </div>
        <article
          className={`replay-story replay-theme-${item.theme}`}
          aria-live="polite"
          aria-label={`Recap card ${index + 1} of ${set.length}`}
        >
          <ReplayMark />
          <div className="replay-story-body">
            <div className="replay-story-top">
              <span>Annual Replay</span>
              <span>{label}</span>
            </div>
            <div className="replay-slide-tag">{item.tag}</div>
            <h2 className="replay-slide-title">{item.title}</h2>
            <div className="replay-content">{item.content}</div>
            <div className="replay-watermark">
              My Reading Room <span>✧</span>
            </div>
          </div>
        </article>
        <div className="replay-source-note">
          {recap.disclaimer}
          {recap.sessionNote && (
            <>
              <br />
              {recap.sessionNote}
            </>
          )}
        </div>
      </div>
      {!data.editable && (
        <p className="replay-sharing-notice">
          This is a view-only recap of a friend&apos;s profile. Only the profile owner can copy a
          recap summary.
        </p>
      )}
    </section>
  );
}
