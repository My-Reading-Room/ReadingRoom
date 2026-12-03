"use client";

import Link from "next/link";
import { useRef, useState } from "react";

import type { ChangeItem } from "@/lib/library-changes";
import { ENRICH_BATCH } from "@/lib/import-limits";
import { ChangeReview } from "../changes/ChangeReview";
import {
  booksForBulk,
  booksNeedingMetadata,
  pendingCatalogReview,
  previewExistingCatalog,
  previewSeriesGroup,
  seriesBackfillQueue,
} from "./actions";

type Task = {
  mode: "series" | "fill" | "editions" | "genres";
  batch: string;
  jobs: string[];
  offset: number;
};
type Group = Awaited<ReturnType<typeof seriesBackfillQueue>>[number];

export function CatalogReview({ seriesFilter, userId }: { seriesFilter?: string; userId: string }) {
  const draftKey = `rr-catalog-review:${userId}`;
  const [queue, setQueue] = useState<Group[] | null>(null);
  const [task, setTask] = useState<Task | null>(null);
  const [items, setItems] = useState<ChangeItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [details, setDetails] = useState({ unmatched: 0, unknown: 0 });
  const [skipped, setSkipped] = useState<string[]>([]);
  const stop = useRef(false);

  function persist(next: Task) {
    setTask(next);
    try {
      if (next.offset < next.jobs.length) sessionStorage.setItem(draftKey, JSON.stringify(next));
      else sessionStorage.removeItem(draftKey);
    } catch {
      /* The lookup can still run without storage. */
    }
  }

  async function resumeSaved() {
    try {
      const raw = sessionStorage.getItem(draftKey);
      if (!raw) {
        setMessage("No saved lookup to resume in this tab.");
        return;
      }
      const saved = JSON.parse(raw) as Task;
      setBusy(true);
      setItems(await pendingCatalogReview(saved.batch));
      persist(saved);
      await run(saved);
    } catch {
      setMessage("Could not resume the saved review.");
      setBusy(false);
    }
  }

  async function run(current: Task) {
    stop.current = false;
    setBusy(true);
    setMessage("");
    let offset = current.offset;
    try {
      while (offset < current.jobs.length && !stop.current) {
        const next = current.mode === "series" ? offset + 1 : offset + ENRICH_BATCH;
        const r =
          current.mode === "series"
            ? await previewSeriesGroup(current.batch, current.jobs[offset])
            : await previewExistingCatalog(
                current.batch,
                current.jobs.slice(offset, next),
                current.mode,
              );
        if (r.error) {
          setMessage(
            current.mode === "series"
              ? `${queue?.find((g) => g.key === current.jobs[offset])?.name ?? "Series"} · ${r.error}`
              : r.error,
          );
          break;
        }
        setItems((items) => [...items, ...(r.items ?? [])]);
        if ("issues" in r && r.issues?.length)
          setSkipped((rows) => [...rows, ...r.issues.map((x) => `${x.label} · ${x.reason}`)]);
        if ("unknown" in r)
          setDetails((s) => ({
            unmatched: s.unmatched + Number(r.unmatched ?? 0),
            unknown: s.unknown + Number(r.unknown ?? 0),
          }));
        offset = Math.min(next, current.jobs.length);
        persist({ ...current, offset });
      }
    } catch {
      setMessage("Preview paused after an interrupted lookup. Resume to retry the same item.");
    } finally {
      setBusy(false);
    }
  }

  async function start(mode: Task["mode"]) {
    setBusy(true);
    setMessage("");
    setItems([]);
    setTask(null);
    setSkipped([]);
    setDetails({ unmatched: 0, unknown: 0 });
    try {
      const jobs =
        mode === "series"
          ? (queue ?? []).filter((g) => g.eligible).map((g) => g.key)
          : mode === "fill"
            ? await booksNeedingMetadata()
            : await booksForBulk(mode);
      if (!jobs.length) {
        setMessage("No books need this lookup.");
        setBusy(false);
        return;
      }
      const current = { mode, batch: crypto.randomUUID(), jobs, offset: 0 };
      persist(current);
      await run(current);
    } catch {
      setMessage("Could not load the library lookup queue.");
      setBusy(false);
    }
  }

  return (
    <section className="card settings-row" id="catalog-review">
      <h2 className="section-title">Catalog updates</h2>
      <p className="text-sm muted">
        Look up metadata first, then review individual books and fields before saving.
      </p>
      <div className="toolbar">
        <button type="button" className="btn" disabled={busy} onClick={() => start("fill")}>
          Preview missing metadata
        </button>
        <button type="button" className="btn" disabled={busy} onClick={() => start("editions")}>
          Preview edition matches
        </button>
        <button type="button" className="btn" disabled={busy} onClick={() => start("genres")}>
          Preview genre refresh
        </button>
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const groups = await seriesBackfillQueue();
              setQueue(
                seriesFilter ? groups.filter((group) => group.name === seriesFilter) : groups,
              );
            } catch {
              setMessage("Could not load your series.");
            } finally {
              setBusy(false);
            }
          }}
        >
          {seriesFilter ? `Review ${seriesFilter}` : "Update existing series data"}
        </button>
      </div>
      {!task && (
        <button type="button" className="btn sm" disabled={busy} onClick={resumeSaved}>
          Resume saved lookup
        </button>
      )}
      {queue && (
        <>
          <p className="tiny">
            {queue.filter((g) => g.eligible).length} groups eligible ·{" "}
            {queue.filter((g) => !g.eligible).length} already complete ·{" "}
            {queue.reduce((n, g) => n + g.manual, 0)} books with a saved manual total
          </p>
          <p className="tiny">
            Totals reflect currently cataloged installments. Source{" "}
            <a href="https://www.listofbooks.net" target="_blank" rel="noreferrer">
              List Of Books
            </a>
            .
          </p>
          <button type="button" className="btn" disabled={busy} onClick={() => start("series")}>
            Preview series backfill
          </button>
        </>
      )}
      {task && (
        <div className="toolbar form-footer">
          <span role="status">
            {task.offset}/{task.jobs.length} lookups reviewed
            {task.mode === "series"
              ? ` · ${details.unmatched} unmatched books · ${details.unknown} unknown totals`
              : ""}
          </span>
          {busy ? (
            <button
              type="button"
              className="btn sm"
              onClick={() => {
                stop.current = true;
              }}
            >
              Pause after current lookup
            </button>
          ) : (
            task.offset < task.jobs.length && (
              <>
                <button type="button" className="btn sm" onClick={() => run(task)}>
                  Resume lookup
                </button>
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => {
                    const key = task.jobs[task.offset];
                    setSkipped((rows) => [...rows, queue?.find((g) => g.key === key)?.name ?? key]);
                    persist({ ...task, offset: task.offset + 1 });
                    setMessage("");
                  }}
                >
                  Skip current item
                </button>
              </>
            )
          )}
        </div>
      )}
      {message && (
        <p className="notice warn" role="status">
          {message}
        </p>
      )}
      {skipped.length > 0 && (
        <details>
          <summary>Skipped or unavailable ({skipped.length})</summary>
          <ul>
            {skipped.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </details>
      )}
      {!busy && <ChangeReview key={task?.batch ?? "catalog"} items={items} />}
      <p className="tiny">
        <Link href="/library/changes">Library update history</Link> contains saved reviews if you
        leave this page.
      </p>
    </section>
  );
}
