import { redirect } from "next/navigation";

/** Old address: adding is /books/add now (keeps ?from=log). */
export default async function OldAddPage({ searchParams }: PageProps<"/library/add">) {
  redirect((await searchParams).from === "log" ? "/books/add?from=log" : "/books/add");
}
