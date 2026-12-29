import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { getMyShelves } from "@/data/reader-shelves";
import { getShelfData } from "@/data/shelf";

import { FillMetadataButton } from "../library/FillMetadataButton";
import { LibraryView } from "../library/LibraryView";

export const metadata: Metadata = { title: "Every book" };

/**
 * Every book: the whole library as a filterable list with bulk shelving.
 * Opened from "See every book" on the shelf; replaces /library and /shelf.
 */
export default function EveryBookPage() {
  return (
    <div className="every-book">
      <header className="insights-head">
        <h1 className="page-title">Every book</h1>
        <nav className="insights-nav" aria-label="Every book">
          <Link href="/books" aria-current="page">
            List
          </Link>
          <Link href="/books/add">Add a book</Link>
        </nav>
      </header>
      <Suspense fallback={<p className="insights-sub">Opening your library…</p>}>
        <List />
      </Suspense>
    </div>
  );
}

async function List() {
  const [{ books }, { shelves, shelvesByBook }] = await Promise.all([
    getShelfData(),
    getMyShelves(),
  ]);
  const favorites = books.filter((b) => b.favorite).length;
  return (
    <>
      <p className="insights-sub every-book-count">
        {books.length} {books.length === 1 ? "book" : "books"}, {favorites}{" "}
        {favorites === 1 ? "favorite" : "favorites"}
      </p>
      <LibraryView books={books} shelves={shelves} shelvesByBook={shelvesByBook} />
      <div className="every-book-tools">
        <FillMetadataButton />
      </div>
    </>
  );
}
