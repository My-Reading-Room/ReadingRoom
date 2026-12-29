// Old addresses from before the 2026 redesign, so bookmarks and installed apps
// keep working. Temporary (307) for now: browsers cache permanent redirects,
// which would make a mistake hard to undo. Query strings pass through, so
// /library?list=… keeps its filter and /recaps?kind=…&end=… its period.
import type { Redirect } from "next/dist/lib/load-custom-routes";

export const LEGACY_REDIRECTS: Redirect[] = [
  { source: "/library", destination: "/books", permanent: false },
  { source: "/library/add", destination: "/books/add", permanent: false },
  { source: "/library/import", destination: "/books/add?section=import", permanent: false },
  { source: "/library/shelves", destination: "/books/add?section=shelves", permanent: false },
  { source: "/shelf", destination: "/books?view=arrange", permanent: false },
  { source: "/recaps", destination: "/insights/replay", permanent: false },
  {
    source: "/friends",
    has: [{ type: "query", key: "view", value: "(?<view>reviews|challenges|compare)" }],
    destination: "/friends/:view",
    permanent: false,
  },
];
