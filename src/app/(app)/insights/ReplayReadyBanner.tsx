"use client";

import Link from "next/link";
import { useMemo, useSyncExternalStore } from "react";

import type { InsightsData } from "@/data/insights";
import { replayWindowOpen } from "@/lib/reading-replay";
import { replaySeenKey } from "@/lib/replay-ready";
import type { IsoDate } from "@/lib/types";
import { Icon } from "@/components/Icon";

import { replayModel } from "./replay/ReplayView";

// "Seen" lives in device storage; re-read it whenever storage changes.
const onStorage = (change: () => void) => {
  window.addEventListener("storage", change);
  return () => window.removeEventListener("storage", change);
};

/**
 * "Your Replay is here" on Insights from December 10 to 31, once per year per
 * device, when the reader has something to look back on (owner only).
 */
export function ReplayReadyBanner({
  data,
  today,
  ownerId,
}: {
  data: InsightsData;
  today: IsoDate;
  ownerId: string;
}) {
  const year = today.slice(0, 4);
  const key = replaySeenKey(ownerId, "year", `${year}-12-31`);
  const open = replayWindowOpen(today);
  const hasData = useMemo(() => open && replayModel(data, today).hasAnyData, [open, data, today]);
  // Read "seen" from device storage after hydration (the server never knows it).
  const seen = useSyncExternalStore(
    onStorage,
    () => {
      try {
        return localStorage.getItem(key) === "seen";
      } catch {
        return true; // no storage: don't nag
      }
    },
    () => true,
  );
  if (!open || !hasData || seen) return null;
  const markSeen = () => {
    try {
      localStorage.setItem(key, "seen");
    } catch {
      // private mode
    }
    window.dispatchEvent(new StorageEvent("storage"));
  };
  return (
    <aside className="replay-ready-banner" aria-label="Your Reading Replay" role="status">
      <div className="replay-ready-content">
        <p className="hand-note">
          <Icon name="replay" className="tinted" /> Your {year} Replay is here
        </p>
        <p>Look back on the year so far: your books, your hours and when you read most.</p>
        <div className="replay-ready-actions">
          <Link className="btn-paint" href="/insights/replay" onClick={markSeen}>
            See your {year}
          </Link>
          <button className="btn-link" type="button" onClick={markSeen}>
            Not now
          </button>
        </div>
      </div>
    </aside>
  );
}
