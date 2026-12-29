"use client";

import Link from "next/link";
import { useState } from "react";

import { useActionForm } from "@/hooks/useActionForm";
import { useLocalToday } from "@/hooks/useLocalToday";
import { STATUS_TEXT } from "@/lib/book-display";
import { seriesMetadata } from "@/lib/series-insights";
import type { UserBook } from "@/lib/types";

import { saveBook, type BookActionState } from "./actions";
import { CoverPreview } from "./CoverPreview";
import { GenrePicker } from "./GenrePicker";

const RATINGS = Array.from({ length: 20 }, (_, i) => (i + 1) / 4);

type FieldProps = {
  label: string;
  name: string;
  defaultValue?: string | number | null;
  type?: string;
  wide?: boolean;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "defaultValue">;

function Field({ label, name, defaultValue, type = "text", wide, ...rest }: FieldProps) {
  return (
    <div className={wide ? "formfield span2" : "formfield"}>
      <label htmlFor={`edit-${name}`}>{label}</label>
      <input
        className="input"
        id={`edit-${name}`}
        name={name}
        type={type}
        defaultValue={defaultValue ?? ""}
        {...rest}
      />
    </div>
  );
}

/**
 * Everything editable about one book, grouped like the design: where you are,
 * kind of book, series, this copy (rarer fields behind "More details") and
 * notes. Field names match saveBook(), which validates every value again.
 */
export function BookEditForm({ book, backHref }: { book: UserBook; backHref: string }) {
  const { state, pending, onSubmit } = useActionForm<BookActionState>(
    saveBook.bind(null, book.id),
    {},
  );
  const today = useLocalToday();
  const series = seriesMetadata(book);
  const [more, setMore] = useState(false);

  return (
    <form onSubmit={onSubmit} className="book-edit-form">
      <input type="hidden" name="today" value={today} />
      {/* Fresh fields after any save or lookup (they use defaultValue), while the
          form itself, and so its success message, stays mounted. */}
      <div key={book.updated_at}>
        <section className="edit-section" aria-labelledby="edit-where">
          <h2 id="edit-where">Where you are</h2>
          <div className="formgrid">
            <div className="formfield">
              <label htmlFor="edit-status">Shelf</label>
              <select className="select" id="edit-status" name="status" defaultValue={book.status}>
                {Object.entries(STATUS_TEXT).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className="formfield">
              <label htmlFor="edit-rating">Your rating</label>
              <select
                className="select"
                id="edit-rating"
                name="rating"
                defaultValue={book.rating ?? ""}
              >
                <option value="">Not rated yet</option>
                {RATINGS.map((r) => (
                  <option key={r} value={r}>
                    {r} of 5
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="formgrid three">
            <Field label="Started" name="started_on" type="date" defaultValue={book.started_on} />
            <Field
              label="Finished"
              name="finished_on"
              type="date"
              defaultValue={book.finished_on}
            />
            <Field
              label="Current page"
              name="current_page"
              type="number"
              min={0}
              defaultValue={book.current_page ?? 0}
            />
          </div>
        </section>

        <section className="edit-section" aria-labelledby="edit-kind">
          <h2 id="edit-kind">Kind of book</h2>
          <p className="edit-help">
            The first one is the main kind; it picks the symbol on the spine.
          </p>
          <GenrePicker name="genres" initial={book.genres ?? []} />
        </section>

        <section className="edit-section" aria-labelledby="edit-series">
          <h2 id="edit-series">Series</h2>
          <Field
            label="Series name"
            name="series_name"
            defaultValue={book.series_name || series.series_name}
            maxLength={200}
          />
          <div className="formgrid">
            <Field
              label="Book number"
              name="series_number"
              type="number"
              step={0.5}
              min={0}
              defaultValue={book.series_number ?? series.series_number}
            />
            <Field
              label="Books in the series"
              name="series_total"
              type="number"
              min={1}
              max={500}
              step={1}
              defaultValue={book.series_total}
              placeholder="If you know it"
            />
          </div>
        </section>

        <section className="edit-section" aria-labelledby="edit-copy">
          <h2 id="edit-copy">This copy</h2>
          <div className="formgrid">
            <Field
              label="Pages"
              name="page_count"
              type="number"
              min={1}
              defaultValue={book.page_count}
            />
            <Field
              label="Binding"
              name="binding"
              defaultValue={book.binding}
              placeholder="Paperback, hardcover, ebook"
              maxLength={80}
            />
            <Field
              label="First published"
              name="original_published_year"
              type="number"
              min={1500}
              max={2099}
              defaultValue={book.original_published_year}
            />
            <Field
              label="This edition"
              name="edition_year"
              type="number"
              min={1500}
              max={2099}
              defaultValue={book.edition_year}
              placeholder="Year"
            />
          </div>
          <Field label="ISBN" name="isbn" defaultValue={book.isbn} placeholder="10 or 13 digits" />
          <Field label="Publisher" name="publisher" defaultValue={book.publisher} maxLength={200} />
          <button
            type="button"
            className="btn-link"
            aria-expanded={more}
            aria-controls="edit-more"
            onClick={() => setMore((m) => !m)}
          >
            {more ? "Fewer details" : "More details"}
          </button>
          {/* Hidden, not unmounted, so these values are still submitted. */}
          <div id="edit-more" hidden={!more}>
            <Field
              label="Cover picture address (https)"
              name="cover_url"
              type="url"
              defaultValue={book.cover_url}
              placeholder="https://"
            />
            <CoverPreview />
            <div className="formgrid">
              <Field
                label="Height in mm"
                name="height_mm"
                type="number"
                min={1}
                step={0.1}
                defaultValue={book.height_mm}
              />
              <Field
                label="Thickness in mm"
                name="thickness_mm"
                type="number"
                min={1}
                step={0.1}
                defaultValue={book.thickness_mm}
              />
              <Field
                label="Goodreads number"
                name="goodreads_book_id"
                maxLength={20}
                inputMode="numeric"
                defaultValue={book.goodreads_book_id}
              />
              <Field
                label="Amazon number (ASIN)"
                name="asin"
                maxLength={10}
                defaultValue={book.asin}
              />
            </div>
            <Field
              label="Added to your list"
              name="tbr_added_on"
              type="date"
              defaultValue={book.tbr_added_on}
            />
          </div>
        </section>

        <section className="edit-section" aria-labelledby="edit-notes-label">
          <label id="edit-notes-label" htmlFor="edit-notes" className="edit-section-label">
            Your notes
          </label>
          <p className="edit-help">Only you can see these.</p>
          <textarea
            className="textarea"
            id="edit-notes"
            name="notes"
            rows={4}
            defaultValue={book.notes ?? ""}
            maxLength={20000}
          />
        </section>
      </div>

      {state.error && (
        <div className="notice error" role="alert">
          {state.error}
        </div>
      )}
      <div className="edit-footer">
        <button className="btn-paint" type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save changes"}
        </button>
        <Link className="btn-link" href={backHref}>
          Cancel
        </Link>
        {state.message && (
          <span className="edit-saved" role="status">
            {state.message}
          </span>
        )}
      </div>
    </form>
  );
}
