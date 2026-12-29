import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { getLogData } from "@/data/log";
import { getDailyTarget } from "@/data/today";
import { localToday } from "@/utils/local-today";

import { ReadingTimer } from "./ReadingTimer";

export const metadata: Metadata = { title: "Reading now" };

/**
 * The stopwatch for one book (?book=). The clock itself lives on the device
 * (useReadingClock); this page only knows which book is being timed.
 */
export default async function TimerPage({ searchParams }: PageProps<"/log/timer">) {
  const params = await searchParams;
  const today = await localToday();
  const { userId, selected, bookSessions, daySessions } = await getLogData(
    today,
    typeof params.book === "string" ? params.book : null,
  );
  if (!selected) redirect("/log");
  const target = await getDailyTarget(today);
  const earlier = daySessions.reduce(
    (n, s) => n + (s.duration_minutes > 0 ? s.duration_minutes : 0),
    0,
  );
  return (
    <ReadingTimer
      userId={userId}
      book={selected}
      bookSessions={bookSessions}
      today={today}
      target={target}
      earlierMinutes={earlier}
    />
  );
}
