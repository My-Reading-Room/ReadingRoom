"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { BookCover } from "@/components/BookCover";
import { MetadataFillStatus } from "@/components/MetadataFillStatus";
import type { ImportLibraryBook } from "@/data/library";
import { useMetadataFill } from "@/hooks/useMetadataFill";
import { statusText } from "@/lib/book-display";
import {
  parseGoodreads,
  parseGoodreadsGenreRecommendations,
  parseGoodreadsReadingSessions,
  prepareGoodreadsImport,
  type GoodreadsBook,
  type ImportEntry,
} from "@/lib/goodreads-import";
import { IMPORT_BATCH } from "@/lib/import-limits";
import { Icon } from "@/components/Icon";

import { booksNeedingMetadata, importGoodreadsBatch } from "./actions";

const MB = 1_000_000;

async function readFile(file: File | undefined, maxBytes: number): Promise<string | null> {
  if (!file) return null;
  if (file.size > maxBytes)
    throw new Error(`That file is too large (maximum ${maxBytes / MB} MB).`);
  return file.text();
}

type Entry = ImportEntry<ImportLibraryBook>;

function Row({
  row,
  entry,
  checked,
  onToggle,
}: {
  row: GoodreadsBook;
  entry: Entry;
  checked?: boolean;
  onToggle?: () => void;
}) {
  const extras = [
    entry.kind === "new" ? statusText(row.status) : null,
    entry.kind === "new" && row.review ? "review" : null,
    entry.kind === "new" && row.shelves.length ? `shelves: ${row.shelves.join(", ")}` : null,
  ].filter(Boolean);
  return (
    <li className="import-row">
      {onToggle && (
        <input
          type="checkbox"
          checked={checked}
          onChange={onToggle}
          aria-label={`Import ${row.title}`}
        />
      )}
      <BookCover title={row.title} author={row.author} size="small" />
      <div>
        <strong>{row.title}</strong>
        <div className="tiny">
          {row.author}
          {extras.length ? ` · ${extras.join(" · ")}` : ""}
        </div>
        {entry.kind === "update" && <div className="tiny">Fills: {entry.fills.join(", ")}</div>}
      </div>
    </li>
  );
}

/**
 * Goodreads import. The CSV is read and previewed in this browser; you untick
 * anything you don't want, and only the rows you keep go to the server, where
 * they're validated again and matched against your library.
 */
export function ImportView({
  existing,
  userId,
}: {
  existing: ImportLibraryBook[];
  userId: string;
}) {
  const [csv, setCsv] = useState<string | null>(null);
  const [sessions, setSessions] = useState<Record<string, never[]>>({});
  const [genres, setGenres] = useState<Record<string, string[]>>({});
  const [fileError, setFileError] = useState("");
  const [saving, setSaving] = useState(false);
  const [report, setReport] = useState("");
  // Rows the reader unticked (by position in the CSV).
  const [excluded, setExcluded] = useState<Set<number>>(new Set());
  const [withShelves, setWithShelves] = useState(true);
  const fill = useMetadataFill();

  const parsed = useMemo(() => {
    if (!csv) return { rows: [], error: "" };
    try {
      return {
        rows: parseGoodreads(csv, {
          // Only for the preview: the server always saves rows as the signed-in reader.
          userId,
          existingCount: existing.length,
          sessionsMap: sessions,
          genresMap: genres,
        }),
        error: "",
      };
    } catch (error) {
      return { rows: [], error: `Import error: ${(error as Error).message}` };
    }
  }, [csv, sessions, genres, existing.length, userId]);
  const rows = parsed.rows;
  const plan = useMemo(() => prepareGoodreadsImport(rows, existing), [rows, existing]);
  const byKind = (kind: Entry["kind"]) => plan.entries.filter((e) => e.kind === kind);
  const fresh = byKind("new"),
    updates = byKind("update"),
    unchanged = byKind("unchanged"),
    duplicates = byKind("duplicate");
  const chosen = [...fresh, ...updates].filter((e) => !excluded.has(e.index));
  const shelfNames = [...new Set(rows.flatMap((r) => r.shelves))].sort();

  const toggle = (index: number) =>
    setExcluded((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  const setAll = (entries: Entry[], include: boolean) =>
    setExcluded((prev) => {
      const next = new Set(prev);
      for (const e of entries) {
        if (include) next.delete(e.index);
        else next.add(e.index);
      }
      return next;
    });

  const pick =
    (kind: "csv" | "sessions" | "genres") => async (e: React.ChangeEvent<HTMLInputElement>) => {
      setFileError("");
      setReport("");
      try {
        const text = await readFile(e.target.files?.[0], kind === "csv" ? 8 * MB : 15 * MB);
        if (kind === "csv") {
          setCsv(text);
          setExcluded(new Set());
        } else if (kind === "sessions")
          setSessions(text ? (parseGoodreadsReadingSessions(text) as Record<string, never[]>) : {});
        else setGenres(text ? parseGoodreadsGenreRecommendations(text) : {});
      } catch (error) {
        setFileError(`${kind === "csv" ? "CSV" : "JSON"} error: ${(error as Error).message}`);
      }
    };

  const runImport = async () => {
    const send = chosen.map((e) =>
      withShelves ? rows[e.index] : { ...rows[e.index], shelves: [] },
    );
    setSaving(true);
    setReport("");
    const total = {
      added: 0,
      updated: 0,
      reviews: 0,
      reviewsSkipped: 0,
      shelvesCreated: 0,
      shelved: 0,
    };
    const ids: string[] = [];
    try {
      for (let i = 0; i < send.length; i += IMPORT_BATCH) {
        const result = await importGoodreadsBatch(send.slice(i, i + IMPORT_BATCH));
        if (result.error) {
          setReport(
            `Import stopped after ${total.added} new books: ${result.error} You can safely retry; saved books are kept.`,
          );
          return;
        }
        for (const key of Object.keys(total) as (keyof typeof total)[])
          total[key] += result[key] ?? 0;
        ids.push(...(result.ids ?? []));
      }
    } catch {
      setReport(
        `Import interrupted after ${total.added} new books. You can safely retry; saved books are kept.`,
      );
      return;
    } finally {
      setSaving(false);
    }
    const n = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
    setReport(
      [
        `Added ${n(total.added, "new book")}`,
        `filled missing details on ${n(total.updated, "book")}`,
        total.reviews ? `saved ${n(total.reviews, "private review")}` : "",
        total.reviewsSkipped ? `kept ${n(total.reviewsSkipped, "existing review")}` : "",
        total.shelved
          ? `put books on shelves ${total.shelved} time${total.shelved === 1 ? "" : "s"}${total.shelvesCreated ? ` (${n(total.shelvesCreated, "new shelf")})` : ""}`
          : "",
      ]
        .filter(Boolean)
        .join("; ") + ". Now looking up missing covers, genres and editions…",
    );
    setCsv(null);
    const imported = new Set(ids);
    const needing = (await booksNeedingMetadata()).filter((id) => imported.has(id));
    await fill.start(needing);
  };

  const section = (title: string, entries: Entry[], note: string) =>
    entries.length > 0 && (
      <section className="import-section">
        <div className="toolbar space">
          <h3 className="small-title">
            {title} ({entries.filter((e) => !excluded.has(e.index)).length} of {entries.length}{" "}
            selected)
          </h3>
          <div className="toolbar">
            <button type="button" className="btn sm" onClick={() => setAll(entries, true)}>
              Select all
            </button>
            <button type="button" className="btn sm" onClick={() => setAll(entries, false)}>
              Select none
            </button>
          </div>
        </div>
        <p className="tiny">{note}</p>
        <ul className="import-list">
          {entries.map((e) => (
            <Row
              key={e.index}
              row={rows[e.index]}
              entry={e}
              checked={!excluded.has(e.index)}
              onToggle={() => toggle(e.index)}
            />
          ))}
        </ul>
      </section>
    );

  const skippedList = (title: string, entries: Entry[], note: string) =>
    entries.length > 0 && (
      <details className="import-section">
        <summary>
          {title} ({entries.length}) · {note}
        </summary>
        <ul className="import-list">
          {entries.map((e) => (
            <Row key={e.index} row={rows[e.index]} entry={e} />
          ))}
        </ul>
      </details>
    );

  return (
    <>
      <section className="card">
        <p className="text-sm muted">
          Upload <code>goodreads_library_export.csv</code>, check what will change, untick anything
          you don&apos;t want, then import. Books you already have only get details that are blank;
          nothing you entered is overwritten. Missing covers, genres and editions are looked up
          afterwards.
        </p>
        <div className="formgrid three form-footer">
          <div className="formfield">
            <label htmlFor="goodreads-file">1. Library CSV</label>
            <input
              id="goodreads-file"
              type="file"
              accept=".csv,text/csv"
              className="input"
              onChange={pick("csv")}
              disabled={saving || fill.progress.running}
            />
          </div>
          <div className="formfield">
            <label htmlFor="goodreads-sessions-file">2. reading_sessions.json (optional)</label>
            <input
              id="goodreads-sessions-file"
              type="file"
              accept=".json,application/json"
              className="input"
              onChange={pick("sessions")}
            />
          </div>
          <div className="formfield">
            <label htmlFor="goodreads-genres-file">3. genre_recommendation.json (optional)</label>
            <input
              id="goodreads-genres-file"
              type="file"
              accept=".json,application/json"
              className="input"
              onChange={pick("genres")}
            />
          </div>
        </div>
        {(fileError || parsed.error) && (
          <div className="notice error" role="alert">
            {fileError || parsed.error}
          </div>
        )}
        {(Object.keys(sessions).length > 0 || Object.keys(genres).length > 0) && (
          <div className="notice">
            {Object.keys(sessions).length
              ? `Loaded ${Object.keys(sessions).length} book pass histories. `
              : ""}
            {Object.keys(genres).length
              ? `Loaded optional genre tags for ${Object.keys(genres).length} books.`
              : ""}
          </div>
        )}
        {rows.length > 0 && (
          <>
            <div className="notice">
              {rows.length} rows in the file · {fresh.length} new · {updates.length} with details to
              fill · {unchanged.length} already up to date
              {duplicates.length ? ` · ${duplicates.length} duplicate rows` : ""}
              {plan.reviews.length
                ? ` · ${plan.reviews.length} Goodreads reviews (saved as private reviews; reviews you already have are kept)`
                : ""}
            </div>
            {shelfNames.length > 0 && (
              <label className="inline">
                <input
                  type="checkbox"
                  checked={withShelves}
                  onChange={(e) => setWithShelves(e.target.checked)}
                />{" "}
                Put books on their Goodreads shelves in My shelves ({shelfNames.join(", ")}).
                Missing shelves are created; books already on a shelf stay.
              </label>
            )}
            {section("New books", fresh, "Added to your library.")}
            {section(
              "Books you already have",
              updates,
              "Only blank details are filled in. Untick a book to leave it exactly as it is.",
            )}
            {skippedList("Already up to date", unchanged, "nothing to change")}
            {skippedList("Duplicate rows in the file", duplicates, "imported once")}
          </>
        )}
        <div className="toolbar form-footer">
          <Link className="btn" href="/books">
            Back to library
          </Link>
          <button
            className="btn primary"
            type="button"
            disabled={!chosen.length || saving || fill.progress.running}
            onClick={runImport}
          >
            {saving ? (
              "Importing…"
            ) : (
              <>
                <Icon name="import" /> Import {chosen.length} selected
              </>
            )}
          </button>
        </div>
        {report && (
          <div className="notice" role="status">
            {report}
          </div>
        )}
      </section>
      <MetadataFillStatus progress={fill.progress} onPause={fill.pause} />
    </>
  );
}
