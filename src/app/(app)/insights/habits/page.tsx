import type { Metadata } from "next";

import { getInsightsData } from "@/data/insights";
import { localToday } from "@/utils/local-today";

import { InsightsView } from "../InsightsView";

export const metadata: Metadata = { title: "Habits · Insights" };

/** Insights › Habits, with the same filters (in the address) as every other section. */
export default async function InsightsHabitsPage() {
  const [data, today] = await Promise.all([getInsightsData(), localToday()]);
  return <InsightsView data={data} today={today} section="habits" />;
}
