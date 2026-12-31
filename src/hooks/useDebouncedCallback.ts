"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";

/**
 * Wrap `callback` so it runs only after `delayMs` with no new calls (e.g. 500ms after the
 * last keystroke). `cancel` drops a pending call; a pending call is dropped on unmount.
 * The latest `callback` is always used, so it may close over fresh state.
 */
export function useDebouncedCallback<A extends unknown[]>(
  callback: (...args: A) => void,
  delayMs: number,
) {
  const latest = useRef(callback);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    latest.current = callback;
  }, [callback]);

  const cancel = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  useEffect(() => cancel, [cancel]);

  const run = useCallback(
    (...args: A) => {
      cancel();
      timer.current = setTimeout(() => {
        timer.current = null;
        latest.current(...args);
      }, delayMs);
    },
    [cancel, delayMs],
  );

  return useMemo(() => ({ run, cancel }), [run, cancel]);
}
