import { redirect } from "next/navigation";

import { hasNoBooks } from "@/data/welcome";

/**
 * Like the legacy app, the reading room opens on Insights. A reader with no
 * books yet gets the getting-started page instead.
 */
export default async function HomePage() {
  redirect((await hasNoBooks()) ? "/welcome" : "/insights");
}
