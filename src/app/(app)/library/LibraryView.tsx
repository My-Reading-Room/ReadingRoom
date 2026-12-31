"use client";

import { useMemo, useState } from "react";

import { useIncrementalList } from "@/hooks/useIncrementalList";
import { useLibraryFilters } from "@/hooks/useLibraryFilters";
import { ACTIVITY_LABELS } from "@/lib/book-display";
import { availableGenres, filterLibraryBooks } from "@/lib/library-view";
import type { LibraryBook } from "@/data/library";
import type { ReaderShelf } from "@/data/reader-shelves";
import { Icon } from "@/components/Icon";

import { BookCard } from "./BookCard";
import { BulkShelfBar } from "./BulkShelfBar";
import { LibraryTable } from "./LibraryTable";

const SHELVES: [id: string, label: string][] = [
  ["all", "All Books"],
  ["tbr", "TBR"],
  ["reading", "Reading"],
  ["finished", "Finished"],
  ["dnf", "DNF"],
  ["favorites", "Favorites"],
];

export function LibraryView({
  books,
  shelves,
  shelvesByBook = {},
}: {
  books: LibraryBook[];
  /** Your own shelves; left out on a friend's library (shelves are private). */
  shelves?: ReaderShelf[];
  shelvesByBook?: Record<string, string[]>;
}) {
  const { filters, update, toggleSort } = useLibraryFilters();
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // A shelf in the URL that no longer exists falls back to all books.
  const currentShelf = shelves?.find((s) => s.id === filters.list) ?? null;
  const genres = useMemo(() => availableGenres(books), [books]);
  // A genre in the URL that no longer exists falls back to all genres.
  const genre = ["all", "__uncategorized__", ...genres].includes(filters.genre)
    ? filters.genre
    : "all";

  const list = useMemo(
    () =>
      filterLibraryBooks(books, {
        shelf: filters.shelf,
        mode: filters.mode,
        genre,
        query: filters.query,
        modeForBook: (book) => book.modes,
        sort: filters.sort,
        sortDirection: filters.sortDirection,
      }),
    [books, filters, genre],
  );
  const shown = currentShelf
    ? list.filter((b) => shelvesByBook[b.id]?.includes(currentShelf.id))
    : list;
  // Draw 60 books at a time as the reader scrolls; counts and "select all" use the whole list.
  const { shown: drawn, sentinel } = useIncrementalList<HTMLDivElement>(shown.length, {
    resetKey: `${JSON.stringify(filters)}|${genre}|${selecting}`,
  });
  const visible = shown.slice(0, drawn);
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <>
      <div className="toolbar library-filter-toolbar">
        <input
          className="input library-search"
          type="search"
          value={filters.query}
          onChange={(e) => update({ query: e.target.value })}
          placeholder="Search your library..."
          aria-label="Search your library"
        />
        {SHELVES.map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`btn sm ${filters.shelf === id ? "selected" : ""}`}
            aria-pressed={filters.shelf === id}
            onClick={() => update({ shelf: id })}
          >
            {id === "favorites" && <Icon name="heart" className="tinted" />} {label}
          </button>
        ))}
        <select
          className="select"
          aria-label="Filter library by reading mode"
          value={filters.mode}
          onChange={(e) => update({ mode: e.target.value })}
        >
          <option value="all">All reading modes</option>
          {Object.entries(ACTIVITY_LABELS).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
        <select
          className="select"
          aria-label="Filter library by genre"
          value={genre}
          onChange={(e) => update({ genre: e.target.value })}
        >
          <option value="all">All genres</option>
          <option value="__uncategorized__">Uncategorized</option>
          {genres.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
        {!!shelves?.length && (
          <select
            className="select"
            aria-label="Filter library by one of your shelves"
            value={currentShelf?.id ?? "all"}
            onChange={(e) => update({ list: e.target.value })}
          >
            <option value="all">All my shelves</option>
            {shelves.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.bookCount})
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="library-view-row">
        <span className="text-sm muted" role="status">
          Showing <strong>{shown.length}</strong> of {books.length} books
          {currentShelf ? ` · on “${currentShelf.name}”` : ""}
          {genre !== "all" ? ` · ${genre === "__uncategorized__" ? "Uncategorized" : genre}` : ""}
        </span>
        {shelves && (
          <button
            type="button"
            className={`btn sm ${selecting ? "selected" : ""}`}
            aria-pressed={selecting}
            onClick={() => {
              setSelecting(!selecting);
              setSelected(new Set());
            }}
          >
            {selecting ? "Done selecting" : "Select books"}
          </button>
        )}
        <div className="library-view-toggle" role="group" aria-label="Library display mode">
          {(["cards", "table"] as const).map((view) => (
            <button
              key={view}
              type="button"
              className={`btn sm ${filters.view === view ? "selected" : ""}`}
              aria-pressed={filters.view === view}
              onClick={() => update({ view })}
            >
              {view === "cards" ? "Cards" : "Table"}
            </button>
          ))}
        </div>
      </div>

      {selecting && (
        <div className="toolbar">
          <button
            type="button"
            className="btn sm"
            onClick={() => setSelected(new Set(shown.map((b) => b.id)))}
          >
            Select all {shown.length} shown
          </button>
          <button type="button" className="btn sm" onClick={() => setSelected(new Set())}>
            Clear selection
          </button>
        </div>
      )}

      {shown.length === 0 ? (
        <div className="empty-state">
          <strong>No books here</strong>
          <p className="text-sm muted">Try a different genre, shelf, mode, or search term.</p>
        </div>
      ) : selecting ? (
        // Selecting always uses cards: each card gets a checkbox.
        <div className="book-grid">
          {visible.map((book) => (
            <div key={book.id} className={`book-select ${selected.has(book.id) ? "selected" : ""}`}>
              <input
                type="checkbox"
                aria-label={`Select ${book.title}`}
                checked={selected.has(book.id)}
                onChange={() => toggle(book.id)}
              />
              <BookCard book={book} />
            </div>
          ))}
        </div>
      ) : filters.view === "table" ? (
        <LibraryTable
          books={visible}
          sort={filters.sort}
          sortDirection={filters.sortDirection}
          onSort={toggleSort}
        />
      ) : (
        <div className="book-grid">
          {visible.map((book) => (
            <BookCard key={book.id} book={book} />
          ))}
        </div>
      )}
      {drawn < shown.length && <div ref={sentinel} aria-hidden="true" />}
      {selecting && shelves && (
        <BulkShelfBar
          selected={[...selected]}
          shelves={shelves}
          currentShelf={currentShelf}
          onDone={() => setSelected(new Set())}
        />
      )}
    </>
  );
}
