export const SERIES_LIFECYCLE = {
  auto: "Auto",
  planned: "Plan to start",
  in_progress: "In progress",
  paused: "Paused",
  not_continuing: "Not continuing",
  caught_up: "Caught up",
} as const;

export type SeriesStatus = keyof typeof SERIES_LIFECYCLE;
export type SeriesPreference = {
  series_key: string;
  series_name: string;
  status: string;
  hidden: boolean;
};

export const seriesKey = (name: string) =>
  name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
