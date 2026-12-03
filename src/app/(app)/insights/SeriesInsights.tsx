"use client";

import Link from "next/link";
import { useId, useState, useSyncExternalStore, useTransition } from "react";

import { STATUS_TEXT } from "@/lib/book-display";
import {
  SERIES_LIFECYCLE,
  seriesKey,
  type SeriesStatus,
  type SeriesPreference,
} from "@/lib/series-preferences";
import type { seriesStatistics } from "@/lib/series-insights";

import { saveSeriesPreference } from "./series-actions";

import { HabitKpi } from "./charts";
import { MODE_COLORS, MODE_TEXT, SPEED_KEYS } from "./context";

const PAGE_SIZE = 15;
const FILTERS = [
  ["all", "All statuses"],
  ["started", "In progress"],
  ["finished", "Completed"],
  ["not-started", "Not started"],
  ["unknown", "Unknown total"],
  ["conflicts", "Conflicting totals"],
] as const;
const noSubscription = () => () => {};
const emptySnapshot = () => "";
const getHidden = (key: string) => {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
};

export function SeriesInsights({
  stats,
  ownerId,
  editable,
  preferences,
}: {
  stats: ReturnType<typeof seriesStatistics>;
  ownerId: string;
  editable: boolean;
  preferences: SeriesPreference[];
}) {
  const ids = useId();
  const key = `rr-series-hidden:${ownerId}`;
  const savedHidden = useSyncExternalStore(
    noSubscription,
    () => (editable ? getHidden(key) : ""),
    emptySnapshot,
  );
  const localHidden = new Set(savedHidden.split("\n").filter(Boolean).map(seriesKey));
  const byKey = new Map(preferences.map((p) => [p.series_key, p]));
  const hidden = (name: string) =>
    byKey.get(seriesKey(name))?.hidden ?? localHidden.has(seriesKey(name));
  const currentKeys = new Set(stats.series.map((s) => seriesKey(s.name)));
  const unlinked = preferences.filter((p) => !currentKeys.has(p.series_key));
  const [includeHidden, setIncludeHidden] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState("progress");
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<string | null>(null);

  const matches = stats.series.filter((series) => {
    if (!includeHidden && hidden(series.name)) return false;
    if (!series.name.toLowerCase().includes(query.trim().toLowerCase())) return false;
    switch (filter) {
      case "started":
        return series.started && !series.fullyRead;
      case "finished":
        return series.fullyRead;
      case "not-started":
        return !series.started;
      case "unknown":
        return series.expectedTotal === null && !series.inconsistentTotals;
      case "conflicts":
        return series.inconsistentTotals;
      default:
        return filter.startsWith("personal:")
          ? (byKey.get(seriesKey(series.name))?.status ?? "auto") ===
              filter.slice("personal:".length)
          : true;
    }
  });
  if (sort === "name") matches.sort((a, b) => a.name.localeCompare(b.name));
  if (sort === "rating")
    matches.sort(
      (a, b) => (b.ratingsAverage ?? -1) - (a.ratingsAverage ?? -1) || a.name.localeCompare(b.name),
    );
  const currentPage = Math.min(page, Math.max(0, Math.ceil(matches.length / PAGE_SIZE) - 1));

  return (
    <div className="card settings-row">
      <h3 className="small-title">Series progress &amp; reading patterns</h3>
      <div className="habit-kpis">
        <HabitKpi value={stats.fullSeries} label="All known volumes read" />
        <HabitKpi value={stats.startedNotComplete} label="Started series still open" />
        <HabitKpi value={stats.tracked} label="Series in library" />
        <HabitKpi value={stats.unverified} label="Started · total unconfirmed" />
      </div>
      {stats.tracked ? (
        <>
          <div className="toolbar series-toolbar">
            <input
              className="input"
              type="search"
              aria-label="Search series"
              placeholder="Search series"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
            />
            <select
              className="select"
              value={filter}
              aria-label="Filter series by status"
              onChange={(e) => {
                setFilter(e.target.value);
                setPage(0);
              }}
            >
              {FILTERS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
              {editable && (
                <optgroup label="Your lifecycle status">
                  {Object.entries(SERIES_LIFECYCLE).map(([value, label]) => (
                    <option value={`personal:${value}`} key={value}>
                      {label}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            <select
              className="select"
              value={sort}
              aria-label="Sort series"
              onChange={(e) => {
                setSort(e.target.value);
                setPage(0);
              }}
            >
              <option value="progress">Started first</option>
              <option value="name">Name</option>
              <option value="rating">Rating</option>
            </select>
            {editable && (
              <label className="inline">
                <input
                  type="checkbox"
                  checked={includeHidden}
                  onChange={(e) => {
                    setIncludeHidden(e.target.checked);
                    setPage(0);
                  }}
                />
                Show hidden
              </label>
            )}
          </div>
          {matches.length === 0 && (
            <p className="tiny" role="status">
              No series match these filters.
            </p>
          )}
          {matches.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE).map((x, index) => {
            const isOpen = open === x.name;
            const saved = byKey.get(seriesKey(x.name));
            const status = (saved?.status ?? "auto") as SeriesStatus;
            const id = `${ids}-series-${index}`;
            return (
              <div key={x.name} className="series-card">
                <button
                  type="button"
                  className="series-summary"
                  aria-expanded={isOpen}
                  aria-controls={id}
                  onClick={() => setOpen(isOpen ? null : x.name)}
                >
                  <span>
                    <strong>{x.name}</strong>
                    <small>
                      {x.finishedCount} finished · {x.trackedCount} tracked
                      {x.ratingsAverage != null ? ` · ${x.ratingsAverage.toFixed(2)} ★` : ""}
                      {hidden(x.name) ? " · Hidden" : ""}
                      {status !== "auto" && ` · Your status: ${SERIES_LIFECYCLE[status]}`}
                    </small>
                  </span>
                  <span className="series-status">
                    {x.inconsistentTotals
                      ? "Conflicting totals"
                      : x.expectedTotal === null
                        ? "Total unknown"
                        : x.fullyRead
                          ? "Fully read"
                          : x.started
                            ? "In progress"
                            : "Not started"}
                  </span>
                </button>
                <div id={id} hidden={!isOpen}>
                  {isOpen && (
                    <>
                      <p className="tiny">
                        {x.expectedTotal
                          ? `${x.expectedTotal} known main books`
                          : x.inconsistentTotals
                            ? "Review the conflicting totals in Book Details."
                            : "Series total is unknown."}
                      </p>
                      <div className="series-installments">
                        {x.rows.map((b) => (
                          <div key={b.bookId} className="series-installment">
                            <Link href={`/books/${b.bookId}`}>
                              <strong>
                                #{b.number} {b.title}
                              </strong>
                            </Link>
                            <span>
                              {STATUS_TEXT[b.status as keyof typeof STATUS_TEXT] ?? b.status}
                            </span>
                            <span>
                              {b.rating === null ? "Unrated" : `${b.rating.toFixed(2)} ★`}
                            </span>
                            <div
                              className="series-rating-track"
                              title={b.rating === null ? "No rating" : `${b.rating} stars`}
                            >
                              <i style={{ width: `${((b.rating || 0) / 5) * 100}%` }} />
                            </div>
                            <div
                              className="series-mode-chart"
                              aria-label="Reading modes by recorded minutes"
                            >
                              {SPEED_KEYS.map((mode) => {
                                const m = b.speed[mode].minutes;
                                return m > 0 ? (
                                  <i
                                    key={mode}
                                    style={{
                                      width: `${b.speed.overall.minutes ? (m / b.speed.overall.minutes) * 100 : 0}%`,
                                      background: MODE_COLORS[mode],
                                    }}
                                    title={`${MODE_TEXT[mode]}: ${Math.round(m)} measured minutes`}
                                  />
                                ) : null;
                              })}
                            </div>
                            <small>
                              {b.speed.overall.pagesPerHour == null
                                ? "Speed unavailable"
                                : `${b.speed.overall.pagesPerHour.toFixed(1)} pg/hr`}{" "}
                              · {b.sessions} logs
                            </small>
                          </div>
                        ))}
                      </div>
                      {editable && (
                        <Link
                          className="btn sm"
                          href={`/library/import?series=${encodeURIComponent(x.name)}#catalog-review`}
                        >
                          Review series updates
                        </Link>
                      )}
                      <p className="tiny">
                        Totals are only filled where blank; manually entered totals are never
                        overwritten.
                      </p>

                      {editable && (
                        <SeriesPreferenceForm
                          name={x.name}
                          saved={saved}
                          hidden={hidden(x.name)}
                          unlinked={unlinked}
                        />
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
          {matches.length > PAGE_SIZE && (
            <div className="toolbar series-pagination">
              <button
                type="button"
                className="btn sm"
                disabled={!currentPage}
                onClick={() => {
                  setPage(currentPage - 1);
                  setOpen(null);
                }}
              >
                Previous
              </button>
              <span className="tiny" role="status">
                {currentPage * PAGE_SIZE + 1}–
                {Math.min((currentPage + 1) * PAGE_SIZE, matches.length)} of {matches.length} series
              </span>
              <button
                type="button"
                className="btn sm"
                disabled={(currentPage + 1) * PAGE_SIZE >= matches.length}
                onClick={() => {
                  setPage(currentPage + 1);
                  setOpen(null);
                }}
              >
                Next
              </button>
            </div>
          )}
        </>
      ) : (
        <p className="tiny">
          No series detected yet. Edit name, order or known total in Book Details.
        </p>
      )}
    </div>
  );
}

function SeriesPreferenceForm({
  name,
  saved,
  hidden,
  unlinked,
}: {
  name: string;
  saved?: SeriesPreference;
  hidden: boolean;
  unlinked: SeriesPreference[];
}) {
  const id = useId();
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  return (
    <>
      <form
        className="toolbar"
        key={`${saved?.status ?? "auto"}-${hidden}`}
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          startTransition(async () => {
            setMessage("");
            const result = await saveSeriesPreference({
              name,
              status: String(form.get("status")),
              hidden: form.get("hidden") === "on",
            });
            setMessage("error" in result ? result.error : "Series preferences saved.");
          });
        }}
      >
        <label htmlFor={`${id}-status`}>Your series status</label>
        <select
          id={`${id}-status`}
          name="status"
          className="select"
          defaultValue={saved?.status ?? "auto"}
        >
          {Object.entries(SERIES_LIFECYCLE).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <label className="inline">
          <input type="checkbox" name="hidden" defaultChecked={hidden} /> Hide from Insights
        </label>
        <button className="btn sm" disabled={pending}>
          Save series preferences
        </button>
      </form>
      {unlinked.length > 0 && (
        <form
          className="toolbar"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const source = String(form.get("source") ?? "");
            if (!source) return;
            startTransition(async () => {
              setMessage("");
              const result = await saveSeriesPreference({
                name,
                status: "auto",
                hidden: false,
                source,
              });
              setMessage("error" in result ? result.error : "Series preferences moved.");
            });
          }}
        >
          <label htmlFor={`${id}-source`}>Move preferences from a previous series name</label>
          <select id={`${id}-source`} name="source" className="select" required defaultValue="">
            <option value="">Choose a previous name</option>
            {unlinked.map((entry) => (
              <option key={entry.series_key} value={entry.series_key}>
                {entry.series_name}
              </option>
            ))}
          </select>
          <button className="btn sm" disabled={pending}>
            {saved ? "Replace with previous preferences" : "Move preferences"}
          </button>
        </form>
      )}
      {message && (
        <p className="tiny" role="status">
          {message}
        </p>
      )}
    </>
  );
}
