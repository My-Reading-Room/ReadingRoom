import Link from "next/link";
import { useState } from "react";

import { libraryDataCoverage } from "@/lib/data-coverage";
import { formatDate } from "@/lib/book-display";
import { formatPercent } from "@/lib/insights-period";
import type { IsoDate, ReadingSession, UserBook } from "@/lib/types";

import { HabitKpi } from "./charts";

export function DataCoverage({
  books,
  sessions,
  today,
  editable,
}: {
  books: UserBook[];
  sessions: ReadingSession[];
  today: IsoDate;
  editable: boolean;
}) {
  const coverage = libraryDataCoverage(books, sessions, today);
  const [limit, setLimit] = useState(10);
  return (
    <div className="card settings-row">
      <h3 className="small-title">Data Coverage</h3>
      <p className="section-sub">
        Currently Reading and Finished books · Finish dates are evaluated for Finished books only.
      </p>
      <div className="habit-kpis">
        {(
          [
            ["Start date", coverage.started, coverage.active],
            ["Finish date", coverage.datedFinishes, coverage.finished],
            ["Timed reading log", coverage.timed, coverage.active],
            ["Genre assigned", coverage.genre, coverage.active],
            ["Series and order", coverage.series, coverage.active],
          ] as const
        ).map(([label, count, total]) => (
          <HabitKpi
            key={label}
            value={formatPercent(total ? count / total : null)}
            label={`${label} · ${count}/${total}`}
          />
        ))}
      </div>
      {editable && coverage.review.length > 0 && (
        <details>
          <summary>Review book dates ({coverage.review.length})</summary>
          <ul>
            {coverage.review.slice(0, limit).map(({ book, reasons }) => (
              <li key={book.id}>
                <Link href={`/books/${book.id}`}>{book.title}</Link>
                <div className="tiny">
                  {reasons.join(" · ")} · Updated {formatDate(book.updated_at?.slice(0, 10))}
                </div>
              </li>
            ))}
          </ul>
          {coverage.review.length > limit && (
            <button type="button" className="btn sm" onClick={() => setLimit(limit + 10)}>
              Show more books
            </button>
          )}
        </details>
      )}
    </div>
  );
}
