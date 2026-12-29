// Main menu shared by ShelfHeader (laptop) and PhoneNav (phone bottom bar).
// Replay is temporary until it moves under Insights (redesign step 5); Today
// joins as the first item in step 3.
export const MAIN_NAV = [
  { href: "/insights", label: "Insights", icon: "insights" },
  { href: "/recaps", label: "Replay", icon: "replay" },
  { href: "/friends", label: "Friends", icon: "friends" },
  { href: "/groups", label: "Groups", icon: "groups" },
] as const;
export type NavIcon = (typeof MAIN_NAV)[number]["icon"];

/** True on the item's own page and anything below it (/friends/abc). */
export const isNavActive = (pathname: string, href: string) =>
  pathname === href || pathname.startsWith(`${href}/`);
