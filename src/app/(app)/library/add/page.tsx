import type { Metadata } from "next";
import Link from "next/link";

import { AddBooks } from "./AddBooks";

export const metadata: Metadata = { title: "Add books" };

/** ?from=log: opened from Log Reading, which the new book goes back to. */
export default async function AddBooksPage({ searchParams }: PageProps<"/library/add">) {
  const fromLog = (await searchParams).from === "log";
  return (
    <>
      <Link href={fromLog ? "/log" : "/library"} className="back-link">
        {fromLog ? "← Log reading" : "← My Library"}
      </Link>
      <div className="eyebrow">Your collection</div>
      <h1 className="heading">Add books</h1>
      {fromLog && (
        <p className="subtitle">
          Add the book, and you&apos;ll go straight back to Log reading with it selected.
        </p>
      )}
      <AddBooks fromLog={fromLog} />
    </>
  );
}
