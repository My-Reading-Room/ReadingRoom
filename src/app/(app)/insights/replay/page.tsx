import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { getReplayCircle } from "@/data/friends";
import { getInsightsData } from "@/data/insights";
import { isBriefKind, recapHref } from "@/lib/replay-brief";
import { replaySeenKey } from "@/lib/replay-ready";
import { replayYears } from "@/lib/reading-replay";
import { localToday } from "@/utils/local-today";

import { InsightsNav } from "../InsightsNav";
import { MarkReplaySeen } from "./MarkReplaySeen";
import { ReplayView } from "./ReplayView";

export const metadata: Metadata = { title: "Reading Replay" };

/**
 * Insights › Replay: a year told as cards (?year=2026). The current year joins
 * on December 10, locks after December 31 and stays for good. Weeks and months
 * are on the Insights overview; old /recaps?kind=week links go there.
 */
export default async function ReplayPage({ searchParams }: PageProps<"/insights/replay">) {
  const [params, today] = await Promise.all([searchParams, localToday()]);
  if (isBriefKind(params.kind))
    redirect(recapHref(params.kind, typeof params.end === "string" ? params.end : undefined));
  const years = replayYears(today);
  if (!years.length) redirect("/insights");
  const requested = Number(params.year);
  const year = years.includes(requested) ? requested : years[0];
  const [data, circle] = await Promise.all([getInsightsData(), getReplayCircle(year, today)]);
  return (
    <>
      <MarkReplaySeen replayKey={replaySeenKey(data.ownerId, "year", `${year}-12-31`)} />
      <ReplayView
        key={year}
        data={data}
        today={today}
        year={year}
        years={years}
        yearHref="/insights/replay?year="
        circle={circle}
        nav={<InsightsNav />}
      />
    </>
  );
}
