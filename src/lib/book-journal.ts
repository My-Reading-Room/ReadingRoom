// The "Your reading journal" list on a book page: recent sessions in plain words.
import { addDays, sessionPageProgress } from "./insights-period";
import type { IsoDate, SessionInput } from "./types";

export type JournalRow = { key: string; day: string; amount: string; time: string };

const weekday = (date: IsoDate) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long" });
const shortDay = (date: IsoDate, today: IsoDate) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: date.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric",
  });

/** Today, Yesterday, a weekday within the last week, otherwise a short date. */
export function journalDay(date: IsoDate, today: IsoDate): string {
  if (date === today) return "Today";
  if (date === addDays(today, -1)) return "Yesterday";
  if (date > addDays(today, -7) && date < today) return weekday(date);
  return shortDay(date, today);
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * Newest sessions first: "Wednesday, 28 pages, 42 minutes". Estimated pages
 * (from percentages) are marked "about"; audiobook time says "listening".
 */
export function recentJournal(sessions: SessionInput[], today: IsoDate, limit = 5): JournalRow[] {
  return [...sessions]
    .filter((s) => typeof s.session_date === "string" && s.session_date <= today)
    .sort(
      (a, b) =>
        String(b.session_date).localeCompare(String(a.session_date)) ||
        String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")),
    )
    .slice(0, limit)
    .map((s, i) => {
      const { measured, estimated } = sessionPageProgress(s);
      const minutes = Math.round(Number(s.duration_minutes) || 0);
      const amount = measured
        ? plural(measured, "page")
        : estimated
          ? `about ${plural(estimated, "page")}`
          : "time only";
      const listening = s.activity_mode === "audiobook" ? " listening" : "";
      return {
        key: String(s.id ?? `${s.session_date}-${i}`),
        day: journalDay(s.session_date as IsoDate, today),
        amount,
        time: `${plural(minutes, "minute")}${listening}`,
      };
    });
}
