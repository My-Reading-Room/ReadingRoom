import type { Metadata, Viewport } from "next";
import { DM_Sans, IM_Fell_DW_Pica, Nanum_Pen_Script, Newsreader } from "next/font/google";
import { connection } from "next/server";

import { PaintFilters } from "@/components/PaintFilters";
import { ServiceWorker } from "@/components/ServiceWorker";

import "./design-tokens.css";
import "./globals.css";
import "./components.css";
import "./paint.css";
import "./shelf-nav.css";
import "./today.css";
import "./book.css";
import "./log.css";
import "./insights.css";
import "./friends.css";

// next/font downloads these at build time and serves them from our own origin
// (the CSP only allows font-src 'self'). Roles: docs/DESIGN_SYSTEM.md.
const fell = IM_Fell_DW_Pica({
  variable: "--font-fell",
  weight: "400",
  style: ["normal", "italic"],
  subsets: ["latin"],
});
const pen = Nanum_Pen_Script({ variable: "--font-pen", weight: "400", subsets: ["latin"] });
const newsreader = Newsreader({
  variable: "--font-newsreader",
  style: ["normal", "italic"],
  subsets: ["latin"],
});
// Old sans; nothing should pick it up once tokens move to Newsreader. Removed in clean-up.
const dmSans = DM_Sans({ variable: "--font-dm-sans", subsets: ["latin"], preload: false });

export const metadata: Metadata = {
  title: { default: "My Reading Room", template: "%s · My Reading Room" },
  description:
    "A private, shared reading room for books, reading sessions, and custom bookshelves.",
  icons: { icon: "/icon.svg", apple: "/icon-192.png" },
  appleWebApp: { capable: true, title: "Reading Room", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#1f4131",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Render every page per request. A prerendered static page would carry no
  // CSP nonce and its scripts would be blocked (src/utils/security/csp.ts).
  await connection();
  return (
    <html
      lang="en"
      className={`${fell.variable} ${pen.variable} ${newsreader.variable} ${dmSans.variable}`}
    >
      <body>
        <PaintFilters />
        {children}
        <ServiceWorker />
      </body>
    </html>
  );
}
