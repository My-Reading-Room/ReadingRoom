/** Date presets use UTC calendar dates, matching the competition scorer. */
export type CompetitionPreset =
  | "this-week"
  | "next-week"
  | "last-week"
  | "this-month"
  | "next-month"
  | "last-month"
  | "this-year"
  | "next-year";

export type CompetitionDates = { first: string; last: string };

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const iso = (date: Date) => date.toISOString().slice(0, 10);
const plusDays = (value: Date, n: number) => new Date(value.getTime() + n * 86400000);

export function competitionDateRange(preset: CompetitionPreset, today: string): CompetitionDates {
  const now = day(today);
  if (!Number.isFinite(now.getTime())) throw new RangeError("Invalid UTC calendar date");
  if (preset.endsWith("week")) {
    const offset = preset === "next-week" ? 7 : preset === "last-week" ? -7 : 0;
    const sunday = plusDays(now, -now.getUTCDay() + offset);
    return { first: iso(sunday), last: iso(plusDays(sunday, 6)) };
  }
  if (preset.endsWith("month")) {
    const offset = preset === "next-month" ? 1 : preset === "last-month" ? -1 : 0;
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
    const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0));
    return { first: iso(start), last: iso(end) };
  }
  const y = now.getUTCFullYear() + (preset === "next-year" ? 1 : 0);
  return { first: `${y}-01-01`, last: `${y}-12-31` };
}

export function competitionDateError(first: string, last: string, today?: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(first) || !/^\d{4}-\d{2}-\d{2}$/.test(last)) {
    return "Select both calendar dates.";
  }
  const a = day(first);
  const b = day(last);
  if (
    !Number.isFinite(a.getTime()) ||
    !Number.isFinite(b.getTime()) ||
    iso(a) !== first ||
    iso(b) !== last
  ) {
    return "Choose valid calendar dates.";
  }
  const span = (b.getTime() - a.getTime()) / 86400000;
  if (span < 0) return "The end date must be on or after the start date.";
  if (span > 365) return "Events can last up to 366 calendar days.";
  if (today && /^\d{4}-\d{2}-\d{2}$/.test(today)) {
    const current = day(today).getTime();
    if (a.getTime() < current - 3660 * 86400000 || a.getTime() > current + 730 * 86400000) {
      return "The start must be within ten years past or two years ahead.";
    }
  }
  return null;
}
