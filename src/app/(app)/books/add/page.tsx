import type { Metadata } from "next";
import Link from "next/link";

import { getImportLibrary } from "@/data/library";
import { getMyShelves } from "@/data/reader-shelves";
import { requireUser } from "@/utils/supabase/server";

import { AddBooks, AddManualBook } from "../../library/add/AddBooks";
import { ImportView } from "../../library/import/ImportView";
import { ShelfManager } from "../../library/shelves/ShelfManager";

export const metadata: Metadata = { title: "Add a book" };

const SECTIONS = [
  ["find", "Find a book"],
  ["import", "Import from Goodreads"],
  ["shelves", "Your shelves"],
  ["manual", "Add manually"],
] as const;
type Section = (typeof SECTIONS)[number][0];

/**
 * One place to add books: search and add, import a Goodreads export, manage your
 * own shelves, or type a book in (?section=). ?from=log returns to Log reading after adding.
 */
export default async function AddBookPage({ searchParams }: PageProps<"/books/add">) {
  const params = await searchParams;
  const section: Section = SECTIONS.find(([id]) => id === params.section)?.[0] ?? "find";
  const fromLog = params.from === "log";
  return (
    <div className="add-book">
      <header className="insights-head">
        <Link href={fromLog ? "/log" : "/books"} className="back-link">
          {fromLog ? "← Back to Log reading" : "← Every book"}
        </Link>
        <h1 className="page-title">Add a book</h1>
        <nav className="insights-nav" aria-label="Add a book">
          {SECTIONS.map(([id, label]) => {
            const q = new URLSearchParams(id === "find" ? {} : { section: id });
            if (fromLog) q.set("from", "log");
            return (
              <Link
                key={id}
                href={q.size ? `/books/add?${q}` : "/books/add"}
                aria-current={section === id ? "page" : undefined}
                className={id === "manual" ? "nav-end" : undefined}
              >
                {label}
              </Link>
            );
          })}
        </nav>
      </header>
      {section === "find" && (
        <>
          {fromLog && (
            <p className="insights-sub">
              Add the book, and you&apos;ll go straight back to Log reading with it selected.
            </p>
          )}
          <AddBooks
            fromLog={fromLog}
            initialQuery={typeof params.q === "string" ? params.q.slice(0, 200) : ""}
          />
        </>
      )}
      {section === "manual" && <AddManualBook fromLog={fromLog} />}
      {section === "import" && <ImportSection />}
      {section === "shelves" && <ShelvesSection />}
    </div>
  );
}

async function ImportSection() {
  const [books, { claims }] = await Promise.all([getImportLibrary(), requireUser()]);
  return <ImportView existing={books} userId={claims.sub} />;
}

async function ShelvesSection() {
  const { shelves } = await getMyShelves();
  return (
    <>
      <p className="insights-sub">
        Group your books however you like: a book can be on as many shelves as you want. Only you
        can see them. Add books from Every book (choose &ldquo;Select books&rdquo;) or a book&apos;s
        page.
      </p>
      <ShelfManager shelves={shelves} />
    </>
  );
}
