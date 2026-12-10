import type { ActivityMode } from "./types";

type SummarySession = {
  duration_minutes: number;
  activity_mode: string | null;
  log_type: string | null;
  pages_read: number | null;
  end_page: number | null;
  audio_start_minute: number | null;
  audio_end_minute: number | null;
  progress_start_percent: number | null;
  progress_end_percent: number | null;
  estimated_pages: number | null;
};

/** One line describing a logged session's method and progress (Log Reading, history). */
export function sessionSummary(s: SummarySession): string {
  if (s.log_type === "time_only") return `Time only · ${s.duration_minutes}m · pages not tracked`;
  if (s.log_type === "percent") {
    const estimate =
      s.estimated_pages == null
        ? "page estimate unavailable"
        : `~${s.estimated_pages} estimated pages`;
    return `Percentage · ${s.duration_minutes}m · ${s.progress_start_percent}%–${s.progress_end_percent}% · ${estimate}`;
  }
  const method =
    s.log_type === "audio_position"
      ? `Audio ${s.audio_start_minute}–${s.audio_end_minute} min`
      : "Pages";
  const pages =
    s.pages_read == null
      ? s.log_type === "audio_position"
        ? "no page count"
        : "Pages not recorded"
      : `${s.pages_read} ${(s.activity_mode as ActivityMode) === "audiobook" ? "page-equivalents" : "pages"}${
          s.log_type === "pages" && s.end_page != null ? ` · stopped on p. ${s.end_page}` : ""
        }`;
  return `${method} · ${s.duration_minutes}m · ${pages}`;
}
