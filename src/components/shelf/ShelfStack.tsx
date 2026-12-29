"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Avatar } from "@/components/Avatar";
import type { ShelfChromeData } from "@/data/shelf";
import {
  filterShelf,
  headerShelfOrder,
  SHELF_BOARD,
  SHELF_FILTERS,
  shelfFilterCount,
  spineColors,
  type HeaderBook,
  type ShelfFilter,
} from "@/lib/shelf-header";

import { BookSpine } from "./BookSpine";
import { useCurrentBookId } from "./ShelfHeader";
import { ShelfCat, ShelfPlant } from "./ShelfDecor";

const PAGE = 50;

/**
 * Phone top strip: "Your library" opens a short overview (books being read,
 * search, counts and links); "Show all" swaps it for the full stack of lying
 * spines, 50 at a time. The avatar beside it leads to Settings. Closed on every
 * page load, so it never covers the page someone just opened.
 */
export function ShelfStack({ books, prefs, name, avatar, loading }: ShelfChromeData) {
  const pathname = usePathname();
  const currentId = useCurrentBookId();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"overview" | "all">("overview");
  const [filter, setFilter] = useState<ShelfFilter>("all");
  const [query, setQuery] = useState("");
  const toggle = useRef<HTMLButtonElement>(null);
  const viewStart = useRef<HTMLElement>(null);
  const switched = useRef(false);

  // The layout survives navigation, so close the stack whenever the page changes.
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  // After switching views, move focus to the new view's first control.
  useEffect(() => {
    if (switched.current) viewStart.current?.focus();
    switched.current = false;
  }, [view]);

  function show(next: "overview" | "all", nextFilter: ShelfFilter = "all") {
    switched.current = true;
    setFilter(nextFilter);
    setView(next);
  }

  const ordered = headerShelfOrder(books);
  const reading = ordered.filter((b) => b.status === "reading");
  const board = SHELF_BOARD[prefs.finish] ?? SHELF_BOARD.walnut;
  const close = () => setOpen(false);
  const count = loading ? "Opening…" : `${books.length} ${books.length === 1 ? "book" : "books"}`;

  return (
    <div className="shelf-stack">
      <div className="shelf-stack-wall paint-wall">
        <button
          ref={toggle}
          type="button"
          className="shelf-stack-toggle"
          aria-expanded={open}
          aria-controls="shelf-stack-panel"
          onClick={() => {
            setOpen((o) => !o);
            setView("overview");
            setQuery("");
          }}
        >
          <span className="shelf-stack-name">
            <span className="shelf-stack-title">Your library</span>
            <span className="shelf-stack-hint">{open ? "Tap to close" : count}</span>
          </span>
          <svg
            className="shelf-stack-chevron"
            viewBox="0 0 24 24"
            width="22"
            height="22"
            aria-hidden="true"
          >
            <path d="M4 8.5C7 11 9.5 13.5 12 16C14.5 13.5 17 11 20 8" />
          </svg>
          <span className="shelf-stack-ornament" aria-hidden="true">
            {prefs.decor === "cozy" && <ShelfCat width={62} />}
            {prefs.decor === "plant" && <ShelfPlant width={28} />}
            {ordered.slice(0, 2).map((b, i) => (
              <span
                key={b.id}
                className="shelf-stack-stub"
                style={{ background: spineColors(b.title).bg, width: 76 + i * 8 }}
              />
            ))}
          </span>
        </button>
        <Link
          className="shelf-me"
          href="/settings"
          aria-label={`${name}: account and settings`}
          aria-current={pathname === "/settings" ? "page" : undefined}
        >
          <Avatar name={name} avatar={avatar} size={40} />
        </Link>
      </div>
      <div className="shelf-plank thin" aria-hidden="true" style={{ background: board }} />

      {open && (
        <div
          id="shelf-stack-panel"
          className="shelf-stack-panel"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              close();
              toggle.current?.focus();
            }
          }}
        >
          {view === "overview" ? (
            <>
              <input
                ref={viewStart as React.RefObject<HTMLInputElement>}
                type="search"
                className="shelf-search"
                aria-label="Find a book"
                placeholder="Find a book"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query.trim() ? (
                <StackList
                  books={filterShelf(ordered, "all", query)}
                  currentId={currentId}
                  onPick={close}
                  board={board}
                  label="Matching books"
                  empty="No books match that."
                />
              ) : (
                <>
                  {reading.length > 0 && (
                    <>
                      <h2 className="shelf-stack-heading">Reading now</h2>
                      <StackList
                        books={reading}
                        currentId={currentId}
                        onPick={close}
                        board={board}
                        label="Reading now"
                      />
                    </>
                  )}
                  <div className="shelf-stack-counts" role="group" aria-label="Show a shelf">
                    {SHELF_FILTERS.filter(([id]) => id !== "reading").map(([id, label]) => (
                      <button key={id} type="button" onClick={() => show("all", id)}>
                        {label} <span className="shelf-count">{shelfFilterCount(books, id)}</span>
                      </button>
                    ))}
                  </div>
                  {books.length > 0 && (
                    <button
                      type="button"
                      className="btn-paint shelf-stack-all"
                      onClick={() => show("all")}
                    >
                      Show all {books.length} {books.length === 1 ? "book" : "books"}
                    </button>
                  )}
                  {!books.length && !loading && <p className="shelf-empty">Your shelf is empty.</p>}
                </>
              )}
            </>
          ) : (
            <>
              <button
                ref={viewStart as React.RefObject<HTMLButtonElement>}
                type="button"
                className="btn-link shelf-stack-back"
                onClick={() => show("overview")}
              >
                ← Back to overview
              </button>
              <div className="shelf-filters scroll" role="group" aria-label="Show">
                {SHELF_FILTERS.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={filter === id}
                    onClick={() => setFilter(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <StackList
                key={filter}
                books={filterShelf(ordered, filter)}
                currentId={currentId}
                onPick={close}
                board={board}
                label="Your books"
                empty="No books on this shelf yet."
              />
            </>
          )}
          <div className="shelf-stack-links">
            <Link className="btn-link" href="/library">
              See every book
            </Link>
            <Link className="btn-link" href="/library/add">
              Add a book
            </Link>
            <Link className="btn-link" href="/shelf">
              Arrange shelf
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

/** Lying spines on a plank, 50 at a time, loading more as the reader scrolls near the end. */
function StackList({
  books,
  currentId,
  onPick,
  board,
  label,
  empty,
}: {
  books: HeaderBook[];
  currentId: string | null;
  onPick: () => void;
  board: string;
  label: string;
  empty?: string;
}) {
  const [shown, setShown] = useState(PAGE);
  const sentinel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || shown >= books.length) return;
    const observer = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && setShown((n) => n + PAGE),
      { rootMargin: "400px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [shown, books.length]);

  if (!books.length) return empty ? <p className="shelf-empty">{empty}</p> : null;
  return (
    <>
      <ul className="shelf-stack-list" aria-label={label}>
        {books.slice(0, shown).map((book, i) => (
          <li key={book.id} style={{ marginLeft: `${((i * 7) % 5) * 0.6}%` }}>
            <BookSpine book={book} lying current={book.id === currentId} onPick={onPick} />
          </li>
        ))}
      </ul>
      <div ref={sentinel} />
      <div className="shelf-plank thin" aria-hidden="true" style={{ background: board }} />
    </>
  );
}
