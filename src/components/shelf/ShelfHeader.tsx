"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { Avatar } from "@/components/Avatar";
import { BookCover } from "@/components/BookCover";
import type { ShelfChromeData } from "@/data/shelf";
import { useIncrementalList } from "@/hooks/useIncrementalList";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import {
  filterShelf,
  headerShelfOrder,
  HEADER_FILTERS,
  SHELF_BOARD,
  shelfFilterCount,
  showsCover,
  spineLabel,
  type ShelfFilter,
} from "@/lib/shelf-header";

import { BookSpine } from "./BookSpine";
import { isNavActive, MAIN_NAV } from "./nav-items";
import { ShelfCat, ShelfPlant, ShelfWindow } from "./ShelfDecor";

/** The /books/[id] being viewed, so its spine can stand lifted. */
export function useCurrentBookId(): string | null {
  const pathname = usePathname();
  return pathname.match(/^\/books\/([^/]+)/)?.[1] ?? null;
}

/**
 * Laptop header on every page: a bar with the name, menu, Log reading and the
 * reader's avatar (to Settings) that stays at the top of the window, then a
 * scrolling shelf of their books with filters and search, which scrolls away.
 * They are siblings because a sticky bar can't outlive its parent. Hidden on
 * phones, where ShelfStack takes over.
 */
export function ShelfHeader({ books, prefs, name, avatar, loading }: ShelfChromeData) {
  const pathname = usePathname();
  const currentId = useCurrentBookId();
  const [filter, setFilter] = useState<ShelfFilter>("all");
  const [query, setQuery] = useState("");
  const [overflows, setOverflows] = useState(false);
  // Phones hide this header (shelf-nav.css), so draw no spines there at all.
  const wide = useMediaQuery("(min-width: 761px)");

  const ordered = headerShelfOrder(books);
  const list = filterShelf(ordered, filter, query);
  const plain = filter === "all" && !query.trim();
  // Big libraries: draw 60 spines at a time as the row scrolls, not thousands at once.
  const {
    shown,
    sentinel,
    root: scroller,
    done,
  } = useIncrementalList<HTMLLIElement, HTMLDivElement>(wide === false ? 0 : list.length, {
    resetKey: `${filter}|${query}`,
    horizontal: true,
  });

  // Arrows only when the row is wider than the window.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const check = () => setOverflows(el.scrollWidth > el.clientWidth + 4);
    check();
    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => observer.disconnect();
  }, [scroller, shown]);

  function slide(direction: -1 | 1) {
    const el = scroller.current;
    if (!el) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: direction * el.clientWidth * 0.7, behavior: calm ? "auto" : "smooth" });
  }

  return (
    <>
      <header className="shelf-topbar paint-wall">
        <div className="shelf-header-bar">
          <Link className="shelf-brand" href="/">
            {/* The words name the link, so the mark beside them is decorative. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/logo-on-dark.svg" alt="" width={49} height={34} />
            <span className="shelf-brand-words">
              reading <em>room.</em>
            </span>
          </Link>
          <nav className="shelf-nav" aria-label="Main">
            {MAIN_NAV.map(({ href, label }) => {
              const active = isNavActive(pathname, href);
              return (
                <Link key={href} href={href} aria-current={active ? "page" : undefined}>
                  {label}
                </Link>
              );
            })}
          </nav>
          <Link className="btn-paint gold shelf-log" href="/log">
            {/* "Log" on narrower screens so the avatar never wraps; one is always hidden. */}
            <span className="shelf-log-long">Log reading</span>
            <span className="shelf-log-short">Log</span>
          </Link>
          <Link
            className="shelf-me"
            href="/settings"
            aria-label={`${name}: account and settings`}
            aria-current={isNavActive(pathname, "/settings") ? "page" : undefined}
          >
            <Avatar name={name} avatar={avatar} size={44} />
          </Link>
        </div>
      </header>

      <section className="shelf-header" aria-label="Your shelf">
        <div className="shelf-header-wall paint-wall">
          <div className="shelf-row-wrap">
            {overflows && (
              <>
                <button
                  type="button"
                  className="shelf-arrow left"
                  aria-label="Scroll shelf left"
                  onClick={() => slide(-1)}
                >
                  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
                    <path d="M15 4l-8 8 8 8" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="shelf-arrow right"
                  aria-label="Scroll shelf right"
                  onClick={() => slide(1)}
                >
                  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
                    <path d="M9 4l8 8-8 8" />
                  </svg>
                </button>
              </>
            )}
            <div ref={scroller} className="shelf-scroller">
              <ul className="shelf-row" aria-label="Your library" aria-busy={loading || undefined}>
                {list.slice(0, shown).map((book, i) => (
                  <ShelfItem
                    key={book.id}
                    book={book}
                    cover={showsCover(prefs.display_mode, book)}
                    current={book.id === currentId}
                    decorAfter={plain ? decorAfter(prefs.decor, i) : null}
                  />
                ))}
                {!done && <li ref={sentinel} className="shelf-sentinel" aria-hidden="true" />}
                {!list.length && !loading && (
                  <li className="shelf-empty">
                    {books.length ? (
                      "No books match that."
                    ) : (
                      <>
                        Your shelf is empty. <Link href="/books/add">Add your first book</Link>
                      </>
                    )}
                  </li>
                )}
              </ul>
            </div>
            <div
              className="shelf-plank"
              aria-hidden="true"
              style={{ background: SHELF_BOARD[prefs.finish] ?? SHELF_BOARD.walnut }}
            />
          </div>
        </div>

        <div className="shelf-tools">
          <div className="shelf-filters" role="group" aria-label="Show on the shelf">
            {HEADER_FILTERS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={filter === id}
                onClick={() => {
                  setFilter(id);
                  scroller.current?.scrollTo({ left: 0 });
                }}
              >
                {label}{" "}
                {!loading && <span className="shelf-count">{shelfFilterCount(books, id)}</span>}
              </button>
            ))}
          </div>
          <div className="shelf-actions">
            <input
              type="search"
              className="shelf-search"
              aria-label="Find a book on your shelf"
              placeholder="Find a book"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <Link className="btn-link" href="/books">
              See every book
            </Link>
            <Link className="btn-link" href="/books/add">
              Add a book
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}

type Decor = "cat" | "plant" | "window" | null;

/** Ornaments sit after the 2nd and 7th books, as in the design, with a window after the 4th. */
function decorAfter(decor: string, index: number): Decor {
  if (decor === "minimal") return null;
  if (index === 1) return decor === "cozy" ? "cat" : "plant";
  if (index === 3) return "window";
  if (index === 6) return "plant";
  return null;
}

function ShelfItem({
  book,
  cover,
  current,
  decorAfter,
}: {
  book: ShelfChromeData["books"][number];
  cover: boolean;
  current: boolean;
  decorAfter: Decor;
}) {
  return (
    <>
      <li className={cover ? "shelf-item is-cover" : "shelf-item"}>
        {cover ? (
          <Link
            href={`/books/${book.id}`}
            className={current ? "shelf-cover is-current" : "shelf-cover"}
            aria-label={spineLabel(book)}
            aria-current={current ? "page" : undefined}
          >
            <BookCover title={book.title} author={book.author} coverUrl={book.cover_url} />
          </Link>
        ) : (
          <BookSpine book={book} current={current} />
        )}
      </li>
      {decorAfter && (
        <li className="shelf-item is-decor" aria-hidden="true">
          {decorAfter === "cat" ? (
            <ShelfCat />
          ) : decorAfter === "window" ? (
            <ShelfWindow />
          ) : (
            <ShelfPlant />
          )}
        </li>
      )}
    </>
  );
}
