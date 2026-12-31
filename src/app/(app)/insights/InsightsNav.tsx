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

const FILTER_KEYS = ["period", "end", "year", "book", "mode", "metric"];

/**
 * The Insights sections. The period, book and format filters travel with the
 * links, except into Replay, which has its own years.
 */
export function InsightsNav() {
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
      {INSIGHT_SECTIONS.map(({ href, label }) => {
        const current = pathname === href;
        const target = query && href !== "/insights/replay" ? `${href}?${query}` : href;
        return (
          <Link key={href} href={target} aria-current={current ? "page" : undefined}>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
