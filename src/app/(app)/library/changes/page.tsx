import Link from "next/link";
import { z } from "zod";
import { fetchAllRows } from "@/data/fetch-all";
import { requireUser } from "@/utils/supabase/server";
import { ChangeReview } from "./ChangeReview";

export default async function ChangeHistoryPage({ searchParams }: PageProps<"/library/changes">) {
  const { supabase, claims } = await requireUser();
  const params = await searchParams;
  const batch = z.guid().safeParse(params.batch);
  const items = await fetchAllRows((from, to) => {
    const read = supabase.from("library_change_items").select("*").eq("user_id", claims.sub);
    return (batch.success ? read.eq("batch_id", batch.data) : read)
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to);
  });
  const applied = items.filter((x) => x.state !== "pending");
  const pending = items.filter((x) => x.state === "pending");
  return (
    <>
      <Link className="back-link" href="/library">
        ← My Library
      </Link>
      <h1 className="heading">Library update history</h1>
      <section className="card settings-row">
        <h2 className="section-title">Applied changes</h2>
        {applied.length ? (
          <ChangeReview items={applied} allowUndo />
        ) : (
          <p className="tiny">No reviewed changes have been applied.</p>
        )}
      </section>
      <section className="card settings-row">
        <h2 className="section-title">Pending reviews</h2>
        {pending.length ? (
          <ChangeReview items={pending} />
        ) : (
          <p className="tiny">No pending changes.</p>
        )}
      </section>
    </>
  );
}
