"use client";

import Link from "next/link";

import { useBookSeries } from "@/hooks/useBookSeries";
import { STATUS_TEXT } from "@/lib/book-display";

/** "The Dune series", but "The Kingkiller Chronicle series" (not "The The …"). */
const heading = (name: string) => (/^the\s/i.test(name) ? `${name} series` : `The ${name} series`);

/** Whole numbers as "1"; novellas and parts keep their decimal ("2.5"). */
const position = (n: number) => String(Number(n.toFixed(2)));

/**
 * The series this book belongs to, in reading order, with the books you have marked. Shown
 * on a book's page when it has a series; quietly absent if Hardcover doesn't know it.
 */
export function SeriesPanel({ bookId, seriesName }: { bookId: string; seriesName: string }) {
  const { loading, series, error } = useBookSeries(bookId);
  if (!loading && (!series || !series.rows.length)) {
    return error ? (
      <section className="book-section" aria-labelledby="series-title">
        <h2 id="series-title">{heading(seriesName)}</h2>
        <p className="book-muted">The series list couldn&apos;t be loaded right now.</p>
      </section>
    ) : null;
  }
  const owned = series?.rows.filter((row) => row.owned).length ?? 0;
  return (
    <section
      className="book-section book-series"
      aria-labelledby="series-title"
      aria-busy={loading}
    >
      <h2 id="series-title">{heading(series?.name ?? seriesName)}</h2>
      {loading || !series ? (
        <p className="book-muted">Looking up the series…</p>
      ) : (
        <>
          <p className="book-muted">
            {series.total ? `${series.total} books` : `${series.rows.length} books listed`}
            {series.completed === true ? ", complete" : series.completed === false ? " so far" : ""}
            . You have {owned}.
          </p>
          <ol>
            {series.rows.map((row) => (
              <li key={`${row.position}-${row.title}`} aria-current={row.current || undefined}>
                <span>
                  <span className="series-number">#{position(row.position)}</span>{" "}
                  {row.owned && !row.current ? (
                    <Link href={`/books/${row.owned.id}`}>{row.title}</Link>
                  ) : (
                    <strong>{row.title}</strong>
                  )}
                  {row.year ? ` (${row.year})` : ""}
                </span>
                <span>
                  {row.current ? (
                    "This book"
                  ) : row.owned ? (
                    STATUS_TEXT[row.owned.status]
                  ) : (
                    <Link
                      href={`/books/add?q=${encodeURIComponent(`${row.title} ${row.author}`.trim())}`}
                    >
                      Find it
                    </Link>
                  )}
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
