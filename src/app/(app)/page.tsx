import { redirect } from "next/navigation";

import { hasNoBooks } from "@/data/welcome";

/**
 * The reading room opens on Today. A reader with no books yet gets the
 * getting-started page instead.
 */
export default async function HomePage() {
  redirect((await hasNoBooks()) ? "/welcome" : "/today");
}
