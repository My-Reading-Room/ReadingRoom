"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";

type Destination = { href: string; label: string; short: string; icon: string };
const PERSONAL: Destination[] = [
  { href: "/library", label: "My Library", short: "Library", icon: "library" },
  { href: "/log", label: "Log Reading", short: "Log", icon: "log" },
  { href: "/insights", label: "Insights", short: "Insights", icon: "insights" },
  { href: "/recaps", label: "Recaps", short: "Recaps", icon: "recaps" },
];
const SOCIAL: Destination[] = [
  { href: "/friends", label: "Friends Activity", short: "Feed", icon: "friends" },
  { href: "/friends?view=compare", label: "Compare Friends", short: "Compare", icon: "friends" },
  { href: "/challenges", label: "Challenges", short: "Challenges", icon: "recaps" },
  { href: "/groups", label: "Book Groups", short: "Groups", icon: "friends" },
];
const ACCOUNT: Destination[] = [{ href: "/settings", label: "Settings", short: "Settings", icon: "settings" }];

function Icon({ name }: { name: string }) {
  const paths: Record<string, React.ReactNode> = {
    library: <><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/></>,
    log: <path d="M12 5v14M5 12h14"/>,
    insights: <><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7 16v-4m5 4V8m5 8v-5"/></>,
    friends: <><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></>,
    recaps: <><path d="m12 2 2.7 6.4L21 11l-6.3 2.6L12 20l-2.7-6.4L3 11l6.3-2.6z"/></>,
    settings: <><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="9" strokeDasharray="4 3"/></>,
  };
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

/** One primary route for each feature; shelf layout is linked from the Library page, not duplicated in global navigation. */
export function AppNav() {
  const pathname = usePathname();
  const params = useSearchParams();
  const more = useRef<HTMLDetailsElement>(null);
  const [libraryReturn, setLibraryReturn] = useState("/library");
  const nextLibrary = pathname === "/library" ? `/library${params.size ? `?${params}` : ""}` : null;
  if (nextLibrary && nextLibrary !== libraryReturn) setLibraryReturn(nextLibrary);
  function active(href: string) {
    const [route, search] = href.split("?");
    if (route !== pathname && !(pathname.startsWith(route + "/") && route !== "/reader-tools")) return false;
    if (route === "/friends") return (params.get("view") === "compare") === Boolean(search);
    return true;
  }
  function links(items: Destination[], compact = false) {
    return items.map((dest) => (
      <Link key={dest.href} href={dest.href === "/library" ? libraryReturn : dest.href}
        className={active(dest.href) ? "active" : undefined}
        aria-current={active(dest.href) ? "page" : undefined}
        aria-label={compact ? dest.label : undefined}
        onClick={() => { if (more.current) more.current.open = false; }}>
        {compact && <span className={dest.icon === "log" ? "add-icon" : undefined}><Icon name={dest.icon}/></span>}
        <span className={compact && dest.icon === "log" ? "add-label" : undefined}>{compact ? dest.short : dest.label}</span>
      </Link>
    ));
  }
  return <>
    <nav className="top-nav grouped-app-nav" aria-label="Primary navigation">
      <div className="nav-group" aria-label="Personal"><span className="nav-group-label">Personal</span>{links(PERSONAL)}</div>
      <div className="nav-group" aria-label="Social"><span className="nav-group-label">Social</span>{links(SOCIAL)}</div>
      <div className="nav-group" aria-label="Account">{links(ACCOUNT)}</div>
    </nav>
    <nav className="bottom-nav" aria-label="Mobile navigation">
      {links([PERSONAL[0], PERSONAL[1], PERSONAL[2], SOCIAL[0]], true)}
      <details ref={more} className={ [...PERSONAL.slice(3), ...SOCIAL.slice(1), ...ACCOUNT].some(d => active(d.href)) ? "nav-more active" : "nav-more" }
        onKeyDown={e => { if (e.key === "Escape" && more.current?.open) { more.current.open = false; more.current.querySelector("summary")?.focus(); } }}>
        <summary><span className="nav-more-icon" aria-hidden="true">···</span>More</summary>
        <div className="nav-more-links">
          <div className="nav-overflow-heading">Personal</div>{links(PERSONAL.slice(3))}
          <div className="nav-overflow-heading">Social</div>{links(SOCIAL.slice(1))}
          <div className="nav-overflow-heading">Account</div>{links(ACCOUNT)}
        </div>
      </details>
    </nav>
  </>;
}
