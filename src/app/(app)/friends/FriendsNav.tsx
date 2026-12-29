"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const SECTIONS = [
  { href: "/friends", label: "Activity" },
  { href: "/friends/reviews", label: "Reviews" },
  { href: "/friends/challenges", label: "Challenges" },
  { href: "/friends/compare", label: "Compare" },
] as const;

/** The page title and the four Friends sections (same look as the Insights nav). */
export function FriendsHeader({ title }: { title: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <header className="insights-head">
      <h1 className="page-title">{title}</h1>
      <nav className="insights-nav" aria-label="Friends sections">
        {SECTIONS.map(({ href, label }) => (
          <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>
            {label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
