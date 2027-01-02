import { Suspense } from "react";

import { PhoneNav } from "@/components/shelf/PhoneNav";
import { ShelfHeader } from "@/components/shelf/ShelfHeader";
import { ShelfStack } from "@/components/shelf/ShelfStack";
import { Surroundings } from "@/components/Surroundings";
import { TimeZoneCookie } from "@/components/TimeZoneCookie";
import { getShelfBooks, type ShelfChromeData } from "@/data/shelf";
import { DEFAULT_SHELF_PREFS } from "@/lib/shelf";
import { localSurroundings } from "@/utils/local-today";

// Shown while the library loads, so a slow query never holds up the page.
const LOADING_SHELF: ShelfChromeData = {
  books: [],
  prefs: DEFAULT_SHELF_PREFS,
  name: "",
  loading: true,
};

/** Laptop header and phone strip both render; CSS shows the one that fits. */
function ShelfChrome(data: ShelfChromeData) {
  return (
    <>
      <ShelfHeader {...data} />
      <ShelfStack {...data} />
    </>
  );
}

async function LoadedShelf() {
  return <ShelfChrome {...await getShelfBooks()} />;
}

export default async function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <Surroundings className="app-shell" initial={await localSurroundings()}>
      <TimeZoneCookie />
      {/* The shelf adds a link per book before the page, so let keyboards skip it. */}
      <a className="skip-link" href="#content">
        Skip to content
      </a>
      <Suspense fallback={<ShelfChrome {...LOADING_SHELF} />}>
        <LoadedShelf />
      </Suspense>
      <main id="content" className="page" tabIndex={-1}>
        {children}
      </main>
      <PhoneNav />
    </Surroundings>
  );
}
