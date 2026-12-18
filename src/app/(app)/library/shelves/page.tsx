import type { Metadata } from "next";
import Link from "next/link";

import { getMyShelves } from "@/data/reader-shelves";

import { ShelfManager } from "./ShelfManager";

export const metadata: Metadata = { title: "My shelves" };

export default async function ShelvesPage() {
  const { shelves } = await getMyShelves();
  return (
    <>
      <Link href="/library" className="back-link">
        ← My Library
      </Link>
      <div className="eyebrow">Your collection</div>
      <h1 className="heading">My shelves</h1>
      <p className="subtitle">
        Group your books however you like: a book can be on as many shelves as you want. Only you
        can see them. Add books from your library (choose &ldquo;Select books&rdquo;) or a
        book&apos;s page.
      </p>
      <ShelfManager shelves={shelves} />
    </>
  );
}
