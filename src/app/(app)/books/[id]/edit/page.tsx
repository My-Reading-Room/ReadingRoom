import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { BookCover } from "@/components/BookCover";
import { getBookDetail } from "@/data/books";

import { BookEditForm } from "../BookEditForm";
import { EditionSwitch } from "../EditionSwitch";
import { MetadataLookupCard } from "../MetadataLookupCard";
import { ReadHistoryEditor } from "../ReadHistoryEditor";
import { RemoveBook } from "../RemoveBook";
import { SeriesLookupCard } from "../SeriesLookupCard";

export async function generateMetadata({
  params,
}: PageProps<"/books/[id]/edit">): Promise<Metadata> {
  const { book } = await getBookDetail((await params).id);
  return { title: `Edit ${book.title}` };
}

/**
 * Editing one of your own books: details, lookups, edition, reading passes and
 * removal. A friend's book (or anyone else's) is "not found", as on the book page.
 */
export default async function EditBookPage({ params }: PageProps<"/books/[id]/edit">) {
  const { book, editable, sessions } = await getBookDetail((await params).id);
  if (!editable) notFound();
  const back = `/books/${book.id}`;

  return (
    <article className="edit-book">
      <header className="edit-book-head">
        <Link className="back-link" href={back}>
          ← Back to {book.title}
        </Link>
        <h1 className="page-title">
          Edit <em>{book.title}</em>
        </h1>
      </header>
      <div className="edit-book-grid">
        <aside className="edit-book-side">
          <div className="edit-book-cover">
            <BookCover title={book.title} author={book.author} coverUrl={book.cover_url} />
          </div>
          <p className="edit-help">Looking up fills in blanks. It never replaces what you typed.</p>
          <MetadataLookupCard book={book} />
          <SeriesLookupCard book={book} />
        </aside>
        <div className="edit-book-main">
          <BookEditForm book={book} backHref={back} />
          {/* Not yet redrawn in the design: kept as they are, in the new colours. */}
          <section id="edition" className="edit-section" aria-labelledby="edit-edition">
            <h2 id="edit-edition">Edition</h2>
            <EditionSwitch book={book} />
          </section>
          <section id="passes" className="edit-section" aria-labelledby="edit-passes">
            <h2 id="edit-passes">Readings and their dates</h2>
            <ReadHistoryEditor
              key={`passes-${book.updated_at}`}
              book={book}
              sessions={sessions}
              editable
            />
          </section>
          <RemoveBook bookId={book.id} title={book.title} />
        </div>
      </div>
    </article>
  );
}
