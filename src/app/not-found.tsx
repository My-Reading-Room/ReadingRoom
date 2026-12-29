import type { Metadata } from "next";
import Link from "next/link";

import { ShelfCat, ShelfPlant } from "@/components/shelf/ShelfDecor";

export const metadata: Metadata = { title: "Nothing here" };

/**
 * The 404 page, for unknown addresses and notFound() (such as a room that isn't
 * a friend's). It renders outside the app layout, so there is no shelf header.
 */
export default function NotFound() {
  return (
    <main className="not-found-page">
      <div className="not-found-shelf paint-wall" aria-hidden="true">
        <div className="not-found-decor">
          <ShelfPlant width={70} />
          <ShelfCat width={170} />
        </div>
        <div className="not-found-plank" />
      </div>
      <h1 className="not-found-title">Sorry, nothing here!</h1>
      <p className="not-found-sub">
        This page isn&apos;t on any shelf. The cat looked, briefly, then went back to sleep.
      </p>
      <div className="not-found-actions">
        <Link className="btn-paint" href="/today">
          Back to Today
        </Link>
        <Link className="btn-link" href="/books">
          See every book
        </Link>
      </div>
    </main>
  );
}
