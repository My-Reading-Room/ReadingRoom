"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { isNavActive, MAIN_NAV, type NavIcon } from "./nav-items";

// Stroked 24×24 icons from the design canvas.
const ICONS: Record<NavIcon, string> = {
  today: "M12 6c-2-1.6-5-2-8-2v14c3 0 6 .4 8 2 2-1.6 5-2 8-2V4c-3 0-6 .4-8 2zM12 6v14",
  insights: "M4 20h16M7 16v-4M12 16V6M17 16v-7",
  replay: "M12 2.5 14.5 9l6.5 2.5-6.5 2.5L12 20.5 9.5 14 3 11.5 9.5 9z",
  friends:
    "M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.5c2 .8 3.5 2.7 3.5 5.5",
  groups: "M3 4.5h12v8.5H9.5L6 16.2V13H3ZM18 8.5h3V17h-2.5v3.2L15 17h-4.5",
};

/**
 * Phone bottom bar on the green wall: Today, Insights, Log reading, Friends,
 * Groups. Replay stays on the laptop menu until it moves under Insights (step 5).
 */
export function PhoneNav() {
  const pathname = usePathname();
  const items = MAIN_NAV.filter((item) => item.icon !== "replay").map((item) => {
    const active = isNavActive(pathname, item.href);
    return (
      <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined}>
        <svg viewBox="0 0 24 24" width="25" height="25" aria-hidden="true">
          <path d={ICONS[item.icon]} />
        </svg>
        {item.label}
      </Link>
    );
  });
  return (
    <nav className="phone-nav paint-wall" aria-label="Main">
      {items.slice(0, 2)}
      <Link
        href="/log"
        className="phone-nav-log"
        aria-label="Log reading"
        aria-current={isNavActive(pathname, "/log") ? "page" : undefined}
      >
        <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
          <path d="M12 4.5C12.3 10 11.8 15 12 19.5M4.5 12C10 11.7 15 12.3 19.5 12" />
        </svg>
      </Link>
      {items.slice(2)}
    </nav>
  );
}
