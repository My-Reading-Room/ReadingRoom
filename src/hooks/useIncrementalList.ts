"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Draw a long list a page at a time: `shown` grows by `page` whenever the
 * sentinel element comes near the scroll area (`root`, or the window).
 * Starts over when `resetKey` changes, e.g. on a new filter or search.
 */
export function useIncrementalList<S extends HTMLElement, R extends HTMLElement = HTMLElement>(
  total: number,
  {
    page = 60,
    resetKey = "",
    horizontal = false,
  }: { page?: number; resetKey?: string; horizontal?: boolean } = {},
) {
  const [shown, setShown] = useState(page);
  const [lastKey, setLastKey] = useState(resetKey);
  if (resetKey !== lastKey) {
    setLastKey(resetKey);
    setShown(page);
  }
  const sentinel = useRef<S>(null);
  const root = useRef<R>(null);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || shown >= total) return;
    const observer = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && setShown((n) => n + page),
      { root: root.current, rootMargin: horizontal ? "0px 800px" : "800px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [shown, total, page, horizontal]);

  return { shown: Math.min(shown, total), sentinel, root, done: shown >= total };
}
