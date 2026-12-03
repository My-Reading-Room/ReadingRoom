import type { Metadata } from "next";
import Link from "next/link";

import { AddBooks } from "./AddBooks";

export const metadata: Metadata = { title: "Add books" };

export default async function AddBooksPage({ searchParams }: PageProps<"/library/add">) {
  const params = await searchParams;
  const initialQuery = typeof params.search === "string" ? params.search.trim().slice(0, 120) : "";
  // Only our first-party Log Reading entry may set a return destination.
  const fromLog = params.from === "log";
  const logDate = typeof params.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(params.date)
    ? params.date : "";
  const returnHref = fromLog ? `/log${logDate ? `?date=${logDate}` : ""}` : "/library";
  return (
    <>
      <Link href={returnHref} className="back-link">
        ← {fromLog ? "Back to Log Reading" : "My Library"}
      </Link>
      <div className="eyebrow">Your collection</div>
      <h1 className="heading">Add books</h1>
      <AddBooks initialQuery={initialQuery} returnTo={fromLog ? "log" : ""} logDate={logDate} />
    </>
  );
}
