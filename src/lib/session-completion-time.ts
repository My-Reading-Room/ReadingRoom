/** A recorded local session start + elapsed minutes is enough to compute a finish.
 * Never manufacture a midnight finish time for a date-only historic record.
 * Wall-clock minute addition does not establish an unambiguous instant across a
 * daylight-saving transition; withhold the derived time on transition dates. */
export type CalculatedFinish = { date: string; time: string };

const formatInZone = (date: Date, zone: string) => {
  const values = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  return Object.fromEntries(
    values.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]),
  );
};

/** Reject DST transition days: local wall-clock addition cannot infer the
 * elapsed duration uniquely from a time that is repeated or skipped. */
function hasOffsetTransition(date: string, zone: string): boolean {
  try {
    const noon = new Date(`${date}T12:00:00Z`);
    const before = new Date(noon.getTime() - 24 * 60 * 60 * 1000);
    const after = new Date(noon.getTime() + 24 * 60 * 60 * 1000);
    const localMinute = (instant: Date) => {
      const parts = formatInZone(instant, zone);
      return Date.UTC(
        Number(parts.year),
        Number(parts.month) - 1,
        Number(parts.day),
        Number(parts.hour),
        Number(parts.minute),
      );
    };
    // For a constant offset, UTC and wall clock advance by exactly 48h.
    return localMinute(after) - localMinute(before) !== 48 * 60 * 60 * 1000;
  } catch {
    return true;
  }
}

export function finishFromLoggedSession({
  date,
  startTime,
  minutes,
  timeZone,
}: {
  date: string;
  startTime: string | null | undefined;
  minutes: number;
  timeZone?: string | null;
}): CalculatedFinish | null {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime ?? "") ||
    !Number.isInteger(minutes) ||
    minutes < 1 ||
    minutes > 1440
  )
    return null;
  const start = new Date(`${date}T${startTime}:00Z`);
  if (!Number.isFinite(start.getTime()) || start.toISOString().slice(0, 10) !== date) return null;
  const end = new Date(start.getTime() + minutes * 60000);
  const completedDate = end.toISOString().slice(0, 10);
  if (
    timeZone &&
    (hasOffsetTransition(date, timeZone) || hasOffsetTransition(completedDate, timeZone))
  )
    return null;
  return { date: completedDate, time: end.toISOString().slice(11, 16) };
}

/** For a session just completed today, the current clock minus logged duration
 * is a visible, editable start-time suggestion, not a historical guess. */
export function suggestedCompletedStart({
  date,
  today,
  minutes,
  now = new Date(),
}: {
  date: string;
  today: string;
  minutes: number;
  now?: Date;
}): string {
  if (date !== today || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440) return "";
  const start = new Date(now.getTime() - minutes * 60000);
  const localDate = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  if (localDate(start) !== date) return "";
  return `${String(start.getHours()).padStart(2, "0")}:${String(start.getMinutes()).padStart(2, "0")}`;
}
