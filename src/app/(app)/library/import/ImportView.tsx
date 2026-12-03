"use client";

import { useState } from "react";
import Link from "next/link";

import {
  parseGoodreads,
} from "@/lib/goodreads-import";
import { parseGoodreadsDateEvidence } from "@/lib/goodreads-review";
import type { ChangeItem, ReviewIssue } from "@/lib/library-changes";
import { IMPORT_BATCH } from "@/lib/import-limits";
import { discardPendingBatch } from "../changes/actions";
import { ChangeReview } from "../changes/ChangeReview";
import { previewGoodreadsCsv, previewGoodreadsDates } from "./actions";

type Files = Record<"csv" | "passes" | "activity", File | null>;
async function load(file: File | null) {
  if (!file) return "";
  if (file.size > 15_000_000) throw new Error("The maximum file size is 15 MB.");
  return file.text();
}

export function ImportView({ userId }: { userId: string }) {
  const [files, setFiles] = useState<Files>({
    csv: null,
    passes: null,
    activity: null,
  });
  const [custom, setCustom] = useState(true);
  const [shelvesOnly, setShelvesOnly] = useState(false);
  const [mode, setMode] = useState<"csv" | "dates">("csv");
  const [issues, setIssues] = useState<ReviewIssue[]>([]);
  const [count, setCount] = useState("");
  const [resolution, setResolution] = useState<Record<string, string>>({});
  const [items, setItems] = useState<ChangeItem[]>([]);
  const [batch, setBatch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [issueLimit, setIssueLimit] = useState(12);
  const field = (key: keyof Files, label: string) => (
    <label className="formfield">
      {label}
      <input
        type="file"
        className="input"
        disabled={busy}
        accept={key === "csv" ? ".csv,text/csv" : ".json,application/json"}
        onChange={(e) => {
          const file = e.target.files?.[0] ?? null;
          setFiles((current) => ({ ...current, [key]: file }));
          setItems([]);
          setIssues([]);
          setCount("");
          setError("");
          setResolution({});
        }}
      />
    </label>
  );

  async function preview(kind: "csv" | "dates") {
    const batchId = crypto.randomUUID();
    setBatch(batchId);
    setMode(kind);
    setBusy(true);
    setError("");
    setCount("");
    setIssues([]);
    setItems([]);
    setIssueLimit(12);
    try {
      if (batch) await discardPendingBatch(batch);
      if (kind === "dates") {
        const [passes, activity] = await Promise.all([load(files.passes), load(files.activity)]);
        const records = [
          ...(passes ? parseGoodreadsDateEvidence(passes, "passes") : []),
          ...(activity ? parseGoodreadsDateEvidence(activity, "activity") : []),
        ];
        if (!records.length) {
          setCount("No supported reading passes or Want to Read events found.");
          return;
        }
        const result = await previewGoodreadsDates(
          batchId,
          records,
          [files.passes?.name, files.activity?.name].filter(Boolean).join(" + "),
        );
        if (result.error) throw new Error(result.error);
        setItems(result.items ?? []);
        setIssues(result.issues ?? []);
        const c = result.counts;
        if (c)
          setCount(
            `${c.scanned} scanned · ${c.matched} matching records · ${c.fillable} books with missing dates · ${c.populated} dates already populated · ${c.ambiguous} ambiguous · ${c.invalid} invalid · ${c.unmatched} unmatched`,
          );
        return;
      }
      const csv = await load(files.csv);
      const rows = parseGoodreads(csv, { userId });
      for (let i = 0; i < rows.length; i += IMPORT_BATCH) {
        const subset = rows.slice(i, i + IMPORT_BATCH).map((book, index) => {
          // Reviews and notes are kept out of bulk row proposals and reports.
          const { notes: _notes, ...data } = book;
          void _notes;
          const inputKey = String(i + index);
          return {
            ...data,
            inputKey,
            resolution: resolution[inputKey],
            custom_shelves: custom ? data.custom_shelves : [],
          };
        });
        const result = await previewGoodreadsCsv(
          batchId,
          files.csv?.name ?? "Goodreads CSV",
          subset,
          custom && shelvesOnly,
        );
        if (result.error) throw new Error(result.error);
        setItems((current) => [...current, ...(result.items ?? [])]);
        setIssues((current) => [...current, ...(result.issues ?? [])]);
        setCount(`Reviewed ${Math.min(i + IMPORT_BATCH, rows.length)} of ${rows.length} CSV rows.`);
      }
      if (!rows.length) setCount("The CSV contains no books.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not finish building the preview.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="card settings-row">
        <h2 className="section-title">Goodreads library import</h2>
        <p className="text-sm muted">
          Step 1: Establish your library from the Goodreads CSV. Import books, shelf placement,
          ratings and existing history through a review. JSON recovery is a separate, fill-only step.
          Written reviews and private notes are omitted.
        </p>
        <div className="formgrid">
          {field("csv", "Goodreads library CSV")}
        </div>
        <label className="inline">
          <input
            type="checkbox"
            checked={custom}
            disabled={busy}
            onChange={(e) => setCustom(e.target.checked)}
          />{" "}
          Import custom shelves with Goodreads order
        </label>
        {custom && (
          <label className="inline">
            <input
              type="checkbox"
              checked={shelvesOnly}
              disabled={busy}
              onChange={(e) => setShelvesOnly(e.target.checked)}
            />{" "}
            Update shelves on existing books only
          </label>
        )}
        <div className="toolbar form-footer">
          <button
            type="button"
            className="btn primary"
            disabled={!files.csv || busy}
            onClick={() => preview("csv")}
          >
            Preview CSV import
          </button>
          <Link className="btn" href="/library/changes">
            Library update history
          </Link>
        </div>
      </section>
      <section className="card settings-row" id="goodreads-dates">
        <h2 className="section-title">Step 2 · Recover missing reading dates</h2>
        <p className="text-sm muted">
          Upload reading_sessions.json for missing start/finish dates and activity.json for
          historical Want to Read dates, including books already finished. Review every proposal.
          Existing dates, reading logs, ratings, shelves and all other data are never replaced.
        </p>
        <div className="formgrid">
          {field("passes", "reading_sessions.json")}
          {field("activity", "activity.json (Want to Read actions)")}
        </div>
        <button
          type="button"
          className="btn primary"
          disabled={busy || (!files.passes && !files.activity)}
          onClick={() => preview("dates")}
        >
          Preview missing dates
        </button>
      </section>
      {(busy || count || error || items.length > 0 || issues.length > 0) && (
        <section className="card settings-row">
          <h2 className="section-title">{mode === "csv" ? "CSV review" : "Dates review"}</h2>
          {count && (
            <p className="tiny" role="status">
              {count}
            </p>
          )}
          {busy && (
            <p className="tiny" role="status">
              Preparing review…
            </p>
          )}
          {error && (
            <p className="notice warn" role="alert">
              {error}
            </p>
          )}
          {issues.length > 0 && (
            <details open>
              <summary>Skipped or needs review ({issues.length})</summary>
              <ul>
                {issues.slice(0, issueLimit).map((row, i) => (
                  <li key={i}>
                    <strong>{row.label}</strong> · {row.reason}
                    {row.inputKey && (
                      <label className="formfield">
                        Resolve edition for {row.label}
                        <select
                          className="select"
                          value={resolution[row.inputKey] ?? ""}
                          onChange={(e) => {
                            const value = e.target.value,
                              key = row.inputKey!;
                            setResolution((current) => ({ ...current, [key]: value }));
                          }}
                        >
                          <option value="">Skip this record</option>
                          <option value="new">Review as separate edition</option>
                          {row.candidates?.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </li>
                ))}
              </ul>
              {issues.length > issueLimit && (
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => setIssueLimit(issueLimit + 12)}
                >
                  Show more
                </button>
              )}
              {mode === "csv" && Object.values(resolution).some(Boolean) && (
                <button
                  type="button"
                  className="btn sm"
                  disabled={busy}
                  onClick={() => preview("csv")}
                >
                  Preview with reviewed matches
                </button>
              )}
            </details>
          )}
          {!busy && <ChangeReview key={batch} items={items} />}
        </section>
      )}
    </>
  );
}
