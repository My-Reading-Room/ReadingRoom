"use client";

import Link from "next/link";

import { Icon } from "@/components/Icon";
import { markReplaysSeen, useUnseenReplays } from "@/hooks/useReplaySeen";
import type { ReplayKind } from "@/lib/reading-replay";
import { recapHref } from "@/lib/replay-brief";
import type { IsoDate } from "@/lib/types";

export type RecapReady = { kind: ReplayKind; key: string; year: number; end: IsoDate };

/**
 * "Your week is ready" on Today, until it is opened or dismissed on this
 * device. The annual Replay goes first; a week and a month share one note. With
 * nothing waiting, a Saturday reader hears that tomorrow brings a recap.
 */
export function RecapNote({ ready, tomorrow }: { ready: RecapReady[]; tomorrow: boolean }) {
  const unseen = useUnseenReplays(ready.map((r) => r.key));
  const waiting = ready.filter((r) => unseen.includes(r.key));
  const year = waiting.find((r) => r.kind === "year");
  const shown = year ? [year] : waiting;
  if (!shown.length)
    return tomorrow ? (
      <p className="recap-note hand-note">Your weekly recap arrives tomorrow.</p>
    ) : null;

  const title = year
    ? `Your ${year.year} Replay is here`
    : shown.length > 1
      ? "Your week and your month are ready"
      : `Your ${shown[0].kind} is ready`;
  return (
    <aside className="recap-note" aria-label="Your reading recap">
      <p className="hand-note">
        <Icon name="replay" className="tinted" /> {title}
      </p>
      <div className="recap-note-actions">
        {shown.map((r) => (
          <Link
            key={r.key}
            className="btn-link"
            href={r.kind === "year" ? "/insights/replay" : recapHref(r.kind, r.end)}
            onClick={() => markReplaysSeen([r.key])}
          >
            {r.kind === "year" ? `See your ${r.year}` : `See your ${r.kind}`}
          </Link>
        ))}
        <button
          className="btn-link"
          type="button"
          onClick={() => markReplaysSeen(shown.map((r) => r.key))}
        >
          Not now
        </button>
      </div>
    </aside>
  );
}
