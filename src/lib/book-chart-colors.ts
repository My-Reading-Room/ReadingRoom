/**
 * Chart-only colors for individual books. Cover/spine colors are intentionally
 * separate: two books may share a cover color, but plotted series must not.
 *
 * The categorical palette is ordered so adjacent choices have noticeably
 * different hue and lightness, including for readers with color-vision
 * differences. Assignment is deterministic for the visible books in a chart.
 */
import type { BookInput, SessionInput } from "./types";

export const BOOK_CHART_PALETTE = Object.freeze([
  "#E3A857", // gold (first book in charts, per the redesign)
  "#1F6B82", // teal (second book)
  "#9C432B", // clay
  "#7BAF8D", // sage
  "#51447A", // indigo
  "#CB7E3E", // burnt orange
  "#8FBBC0", // mist blue
  "#7D3E4B", // wine
  "#A8703C", // walnut
  "#3B7C88", // sea
  "#D98B5F", // apricot
  "#39415C", // ink
  "#9DBB8B", // leaf
  "#6E2327", // oxblood
  "#CDB67C", // straw
  "#5B7590", // slate
]);

const normalize = (value: unknown) => String(value ?? "");

/** Map book ID to a color, ignoring demo_color/cover color on purpose.
 * Only books with a session in this chart's selected dataset are assigned.
 * Same visible set -> same colors regardless of input order or session order.
 */
export function bookChartColors(
  books: BookInput[] | null | undefined,
  sessions: SessionInput[] | null | undefined,
): Map<string, string> {
  const visibleIds = new Set((sessions || []).map((s) => normalize(s.user_book_id)));
  const visibleBooks = (books || []).filter(
    (b) => b?.id != null && visibleIds.has(normalize(b.id)),
  );
  visibleBooks.sort(
    (a, b) =>
      normalize(a.title).localeCompare(normalize(b.title), "en", { sensitivity: "base" }) ||
      normalize(a.author).localeCompare(normalize(b.author), "en", { sensitivity: "base" }) ||
      normalize(a.id).localeCompare(normalize(b.id), "en"),
  );
  return new Map(
    visibleBooks.map((b, i) => {
      // Beyond the curated base, spread extra series through hue AND luminance;
      // never silently repeat an identical color for a 17th book.
      const extra = i - BOOK_CHART_PALETTE.length;
      const color =
        extra < 0
          ? BOOK_CHART_PALETTE[i]
          : `hsl(${((31 + extra * 137.508) % 360).toFixed(1)} ${46 + (Math.floor(extra / 24) % 3) * 5}% ${39 + (Math.floor(extra / 16) % 3) * 7}%)`;
      return [normalize(b.id), color];
    }),
  );
}
