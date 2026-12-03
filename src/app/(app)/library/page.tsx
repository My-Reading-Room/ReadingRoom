import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { getOwnLibrary } from "@/data/library";

import { LibraryView } from "./LibraryView";

export const metadata: Metadata = { title: "My Library" };

async function Library() {
  const books = await getOwnLibrary();
  const favorites = books.filter((b) => b.favorite).length;
  return (
    <>
      <div className="toolbar space">
        <div>
          <h1 className="heading">My Library</h1>
          <p className="subtitle">
            {books.length} books · {favorites} favorites · Your personal catalog
          </p>
        </div>
        <Link href="/library/add" className="btn primary">
          + Add books
        </Link>
      </div>
      {books.length === 0 && <section className="card soft">
        <h2 className="small-title">New here?</h2>
        <p>Follow the optional setup tour to choose goals, import Goodreads or add your first book.</p>
        <Link href="/welcome" className="btn primary sm">Open setup tour</Link>
      </section>}
      <LibraryView books={books} defaultShelf="reading" />
      <div className="toolbar library-tools">
        <Link className="btn" href="/reader-tools?view=goodreads">
          Private Goodreads activity
        </Link>
        <Link className="btn" href="/library/import">
          ⇧ Import Goodreads CSV / JSON
        </Link>
        <Link className="btn" href="/library/import#catalog-review">
          Review catalog updates
        </Link>
        <Link className="btn" href="/library/shelves">
          Personal shelves
        </Link>
        <Link className="btn" href="/library/changes">
          Update history
        </Link>
      </div>
    </>
  );
}

export default function LibraryPage() {
  return (
    <>
      <div className="eyebrow">Your collection</div>
      <Suspense fallback={<p className="subtitle">Loading your library…</p>}>
        <Library />
      </Suspense>
    </>
  );
}
