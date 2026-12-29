import type { Metadata } from "next";

import { getInsightsData } from "@/data/insights";
import { localToday } from "@/utils/local-today";

import { InsightsView } from "./InsightsView";
import { ReplayReadyBanner } from "./ReplayReadyBanner";

export const metadata: Metadata = { title: "Insights" };

/** Insights › Overview: the short version, with links into Habits, Pace, Books and Replay. */
export default async function InsightsPage() {
  const [data, today] = await Promise.all([getInsightsData(), localToday()]);
  return (
    <>
      {data.editable && <ReplayReadyBanner data={data} today={today} ownerId={data.ownerId} />}
      <InsightsView data={data} today={today} section="overview" />
    </>
  );
}
