import Link from "next/link";
import { redirect } from "next/navigation";
import { getInsightsData } from "@/data/insights";
import { getReaderEntries } from "@/data/reader-tools";
import { goalProgress } from "@/lib/reader-tools";
import { localToday } from "@/utils/local-today";
import { HistoryImport } from "./HistoryImport";
import { updateReaderTool } from "./actions";

const TOOLS = [
  ["goal", "Reading goals"],
  ["goodreads", "Goodreads activity"],
] as const;

type Payload = Record<string, unknown>;
const payload = (value: unknown) => (value && typeof value === "object" ? value : {}) as Payload;
const str = (v: unknown) => (typeof v === "string" ? v : "");
const first = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
const localDateTime = (value: string) => {
  const date = new Date(value);
  return Number.isFinite(+date)
    ? date.toLocaleString("en-US", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" }) + " UTC"
    : "Timestamp unavailable";
};

function Remove({ kind, id, label = "Remove" }: { kind: string; id: string; label?: string }) {
  return (
    <form action={updateReaderTool}>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="key" value={id} />
      <button className="btn sm" name="operation" value="delete">{label}</button>
    </form>
  );
}

/** Old Read Next and Book of the Year URLs cannot revive removed features. */
export default async function ReaderToolsPage({ searchParams }: PageProps<"/reader-tools">) {
  const params = await searchParams;
  const requestedView = first(params.view);
  if (requestedView === "next") redirect("/library");
  if (requestedView === "bracket") redirect("/recaps");
  const view = requestedView === "goodreads" ? "goodreads" : "goal";
  const [today, data, rows] = await Promise.all([
    localToday(),
    getInsightsData(),
    getReaderEntries(view),
  ]);
  const entries = rows.map((row) => ({
    key: row.entry_key,
    created: row.created_at,
    ...payload(row.payload),
  }));
  const { books, sessions } = data;
  return (
    <>
      <h1 className="heading">{TOOLS.find(([id]) => id === view)?.[1]}</h1>
      <nav className="toolbar" aria-label="Reading tools">
        {TOOLS.map(([id, label]) => (
          <Link key={id} className="btn sm" aria-current={view === id ? "page" : undefined}
            href={`/reader-tools?view=${id}`}>{label}</Link>
        ))}
      </nav>
      {first(params.error) && <p role="alert" className="notice error">{first(params.error)}</p>}
      {first(params.saved) && <p role="status" className="notice">{first(params.saved)}</p>}
      {view === "goal" && (
        <>
          <form action={updateReaderTool} className="card toolbar">
            <input type="hidden" name="kind" value="goal" />
            <label>
              Goal{" "}
              <select className="select" name="metric">
                <option value="books">Annual books finished</option>
                <option value="minutes">Weekly reading minutes</option>
                <option value="pages">Weekly pages progressed (incl. estimates)</option>
              </select>
            </label>
            <label>
              Date within the period{" "}
              <input className="input" type="date" name="date" required defaultValue={today} />
            </label>
            <label>
              Target{" "}
              <input className="input" type="number" name="target" min={1} max={100000} required />
            </label>
            <button className="btn primary">Save goal</button>
          </form>
          <section className="card settings-row">
            <h2 className="section-title">Period goals</h2>
            <p className="tiny">
              Annual book goals use dated completions. Weekly page goals count measured print
              pages plus percentage-estimated page equivalents (clearly approximate). Estimates
              never count toward reading speed. Your daily minutes goal is managed in Insights.
            </p>
            {[
              ...entries,
              ...data.goals.flatMap((g) =>
                g.year && g.books_target && !entries.some((e) => e.key === `books:${g.year}`)
                  ? [
                      {
                        key: `legacy:${g.year}`,
                        metric: "books",
                        date: `${g.year}-01-01`,
                        target: g.books_target,
                        source: "Existing annual goal",
                      },
                    ]
                  : [],
              ),
            ]
              .sort((a, b) => str(payload(b).date).localeCompare(str(payload(a).date)))
              .map((raw) => {
                const row = payload(raw);
                if (!str(row.date) || !str(row.metric)) return null;
                const { period: periodOfGoal, progress } = goalProgress(
                  str(row.metric),
                  str(row.date),
                  today,
                  books,
                  sessions,
                );
                return (
                  <div className="toolbar" key={str(row.key)}>
                    <span>
                      {periodOfGoal.label} ·{" "}
                      {periodOfGoal.end < today
                        ? "Past"
                        : periodOfGoal.start > today
                          ? "Upcoming"
                          : "Current"}{" "}
                      · {str(row.metric) === "pages" ? "~" : ""}{progress} / {String(row.target)} {str(row.metric)} · {str(row.source)}
                    </span>
                    {!str(row.key).startsWith("legacy") && <Remove kind="goal" id={str(row.key)} />}
                  </div>
                );
              })}
          </section>
          <HistoryImport kind="goal" />
        </>
      )}

      {view === "goodreads" && (
        <>
          <HistoryImport kind="goodreads" />
          <section className="card settings-row">
            <h2 className="section-title">Private Goodreads activity</h2>
            {!entries.length && <p>No imported activity yet.</p>}
            {entries
              .sort((a, b) => str(payload(b).time).localeCompare(str(payload(a).time)))
              .map((entry) => {
                const row = payload(entry);
                const book = books.find((b) => b.id === row.bookId);
                return (
                  <div className="toolbar" key={entry.key}>
                    <span>
                      {localDateTime(str(row.time))} · {str(row.action)} ·{" "}
                      {book ? (
                        <Link href={`/books/${book.id}`}>{book.title}</Link>
                      ) : (
                        (str(row.title) || "Book title absent from export") + " · Unmatched"
                      )}
                    </span>
                    <Remove kind="goodreads" id={entry.key} label="Delete activity" />
                  </div>
                );
              })}
          </section>
        </>
      )}
    </>
  );
}
