"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

export const INSIGHT_SECTIONS = [
  { href: "/insights", label: "Overview" },
  { href: "/insights/habits", label: "Habits" },
  { href: "/insights/pace", label: "Pace" },
  { href: "/insights/books", label: "Books" },
  { href: "/insights/replay", label: "Replay" },
] as const;

const FILTER_KEYS = ["period", "year", "book", "mode", "metric"];

/**
 * The Insights sections; Replay only while it is open (December 10–31). The
 * period, book and format filters travel with the links.
 */
export function InsightsNav({ replayOpen }: { replayOpen: boolean }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const kept = new URLSearchParams();
  for (const key of FILTER_KEYS) {
    const value = params.get(key);
    if (value) kept.set(key, value);
  }
  const query = kept.toString();
  return (
    <nav className="insights-nav" aria-label="Insights sections">
      {INSIGHT_SECTIONS.filter(({ href }) => replayOpen || href !== "/insights/replay").map(
        ({ href, label }) => {
          const current = pathname === href;
          // Replay has no filters, so it starts clean.
          const target = query && href !== "/insights/replay" ? `${href}?${query}` : href;
          return (
            <Link key={href} href={target} aria-current={current ? "page" : undefined}>
              {label}
            </Link>
          );
        },
      )}
    </nav>
  );
}
