"use client";

import { createContext, useContext, useSyncExternalStore } from "react";

import { surroundingsAt, type Surroundings as Value } from "@/lib/surroundings";

const Context = createContext<Value | null>(null);

/** The reader's time of day and season, or null outside <Surroundings>. */
export const useSurroundings = () => useContext(Context);

const pack = (v: Value) => `${v.time} ${v.season ?? ""}`;
const fromClock = () =>
  pack(surroundingsAt(new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"));
function onClock(check: () => void) {
  const timer = setInterval(check, 60_000);
  document.addEventListener("visibilitychange", check);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", check);
  };
}

/**
 * Wraps a layout and tells everything in it what it is like outside: CSS through
 * data-time (the wall's colour, paint.css) and drawings through useSurroundings().
 * Starts with the server's answer, so nothing flashes, then follows the
 * browser's clock, because a layout outlives many pages.
 */
export function Surroundings({
  initial,
  className,
  children,
}: {
  initial: Value;
  className: string;
  children: React.ReactNode;
}) {
  const now = useSyncExternalStore(onClock, fromClock, () => pack(initial));
  const [time, season] = now.split(" ");
  const value = { time, season: season || null } as Value;
  return (
    <div className={className} data-time={time}>
      <Context value={value}>{children}</Context>
    </div>
  );
}
