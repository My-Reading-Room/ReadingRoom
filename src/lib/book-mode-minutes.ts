import type { ActivityMode, SessionInput } from "./types";

/** Integer library-card shares that sum to 100% even for evenly split modes. */
export function roundedModeShares(minutes: Record<ActivityMode, number>): Record<ActivityMode, number> {
  const total = READING_MODES.reduce((sum, mode) => sum + Math.max(0, minutes[mode] || 0), 0);
  if (!total) return { reading:0, audiobook:0, read_listen:0 };
  const values = READING_MODES.map(mode => 100 * Math.max(0, minutes[mode] || 0) / total);
  const whole = values.map(Math.floor);
  const remaining = 100 - whole.reduce((sum, part) => sum + part, 0);
  const ranked = values.map((value, i) => ({i, remainder:value-whole[i]}))
    .sort((a,b) => b.remainder-a.remainder || a.i-b.i);
  for (let i=0; i<remaining; i++) whole[ranked[i].i]++;
  return Object.fromEntries(READING_MODES.map((mode, i) => [mode, whole[i]])) as Record<ActivityMode, number>;
}

/** Mode totals from *actual timed sessions*. Combined sessions are one category,
 * not simultaneous minutes attributed to both reading and listening. */
export const READING_MODES: readonly ActivityMode[] = ["reading", "audiobook", "read_listen"];
export type BookModeTotal = { mode: ActivityMode; minutes: number; sessions: number; percent: number };

export function bookModeMinutes(
  sessions: SessionInput[] = [],
  { readNumber }: { readNumber?: number } = {},
): { totalMinutes: number; timedSessions: number; buckets: BookModeTotal[] } {
  const values = new Map<ActivityMode, { minutes: number; sessions: number }>(
    READING_MODES.map((mode) => [mode, { minutes: 0, sessions: 0 }]),
  );
  for (const session of sessions) {
    if (readNumber !== undefined && Number(session.read_number || 1) !== readNumber) continue;
    const minutes = Number(session.duration_minutes);
    if (!Number.isFinite(minutes) || minutes <= 0) continue;
    // Older logs predate activity_mode, and were reading-only.
    const mode: ActivityMode = READING_MODES.includes(session.activity_mode as ActivityMode)
      ? (session.activity_mode as ActivityMode)
      : "reading";
    const entry = values.get(mode)!;
    entry.minutes += minutes;
    entry.sessions++;
  }
  const totalMinutes = [...values.values()].reduce((sum, bucket) => sum + bucket.minutes, 0);
  const timedSessions = [...values.values()].reduce((sum, bucket) => sum + bucket.sessions, 0);
  // Integer percentages use largest remainders so the displayed total is 100%,
  // including the uncommon case of three equally sized categories.
  const exact = READING_MODES.map((mode) =>
    totalMinutes ? (100 * values.get(mode)!.minutes) / totalMinutes : 0,
  );
  const rounded = exact.map(Math.floor);
  const remainders = exact.map((value, i) => ({ i, remainder: value - rounded[i] }));
  remainders.sort((a, b) => b.remainder - a.remainder || a.i - b.i);
  const unassigned = totalMinutes ? 100 - rounded.reduce((sum, n) => sum + n, 0) : 0;
  for (let i = 0; i < unassigned; i++) rounded[remainders[i].i]++;
  return {
    totalMinutes,
    timedSessions,
    buckets: READING_MODES.map((mode, i) => ({ mode, ...values.get(mode)!, percent: rounded[i] })),
  };
}
