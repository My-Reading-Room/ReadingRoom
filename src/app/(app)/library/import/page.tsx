import type { Metadata } from "next";
import Link from "next/link";

import { requireUser } from "@/utils/supabase/server";

import { CatalogReview } from "./CatalogReview";
import { ImportView } from "./ImportView";

export const metadata: Metadata = { title: "Import from Goodreads" };

export default async function ImportPage({ searchParams }: PageProps<"/library/import">) {
  const { claims } = await requireUser();
  const params = await searchParams;
  return (
    <>
      <Link href="/library" className="back-link">
        ← My Library
      </Link>
      <div className="eyebrow">Your collection</div>
      <h1 className="heading">Import from Goodreads</h1>
      <ImportView userId={claims.sub} />
      <details className="card settings-row" id="advanced-metadata-tools">
        <summary className="section-title">Advanced metadata tools · optional</summary>
        <p className="section-sub">Edition matching, genre refreshes and catalog lookups are optional. Finish your two-step Goodreads foundation first; some advanced actions can replace values after review.</p>
        <CatalogReview
          userId={claims.sub}
          seriesFilter={typeof params.series === "string" ? params.series.slice(0, 300) : undefined}
        />
      </details>
    </>
  );
}
