"use client";

import { useEffect, useState } from "react";

import type { SeriesRow } from "@/lib/series-shelf";

export type BookSeriesData = {
  name: string;
  total: number | null;
  completed: boolean | null;
  rows: SeriesRow[];
};

/**
 * The series a book belongs to, with the reader's copies marked, from our sign-in-only
 * API (the browser never calls Hardcover). `series` is null when none is known.
 */
export function useBookSeries(bookId: string) {
  const [state, setState] = useState<{
    loading: boolean;
    series: BookSeriesData | null;
    error: boolean;
  }>({ loading: true, series: null, error: false });

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/books/series?book=${encodeURIComponent(bookId)}`, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const { series } = (await res.json()) as { series: BookSeriesData | null };
        setState({ loading: false, series, error: false });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ loading: false, series: null, error: true });
      });
    return () => controller.abort();
  }, [bookId]);

  return state;
}
