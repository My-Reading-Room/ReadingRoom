// Goodreads series titles are a useful source of *order*, not of full series size.
// This module never assumes that the highest imported installment is the final one.
import type { BookInput } from "./types";

export type ParsedSeries = { title: string; series_name: string; series_number: number };

export function parseSeriesFromTitle(title: unknown): ParsedSeries | null {
  const original = String(title || "").trim();
  // Goodreads: "Dune (Dune #1)", "The Name (Series, #2)", "Title (Series #2.5)".
  const match = original.match(/^(.+?)\s+\(\s*([^()#]{2,120}?)\s*,?\s*#\s*(\d+(?:\.\d+)?)\s*\)$/u);
  if (!match) return null;
  const seriesName = match[2].trim().replace(/,\s*$/, "").trim();
  const number = Number(match[3]);
  if (!seriesName || !Number.isFinite(number) || number < 0 || number > 999) return null;
  return { title: match[1].trim(), series_name: seriesName, series_number: number };
}

export function seriesMetadata(book: BookInput = {}) {
  const inferred = parseSeriesFromTitle(book.title);
  const name = String(book.series_name || "").trim() || inferred?.series_name || null;
  const raw: unknown = book.series_number;
  const explicit = raw !== "" && raw != null && Number.isFinite(Number(raw));
  const number = explicit ? Number(raw) : (inferred?.series_number ?? null);
  return {
    series_name: name,
    series_number: name ? number : null,
    inferred: !book.series_name && Boolean(inferred),
  };
}
