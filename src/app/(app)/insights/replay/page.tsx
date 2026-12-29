import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { getInsightsData } from "@/data/insights";
import { replayWindowOpen } from "@/lib/reading-replay";
import { localToday } from "@/utils/local-today";

import { InsightsNav } from "../InsightsNav";
import { ReplayView } from "./ReplayView";

export const metadata: Metadata = { title: "Reading Replay" };

/**
 * Insights › Replay: the current year so far, open from December 10 to 31.
 * Outside that window (and for old /recaps?kind=… links) it goes to Insights.
 */
export default async function ReplayPage() {
  const today = await localToday();
  if (!replayWindowOpen(today)) redirect("/insights");
  const data = await getInsightsData();
  return <ReplayView data={data} today={today} nav={<InsightsNav replayOpen />} />;
}
