import { redirect } from "next/navigation";

/** Old address: Every book is /books now. Filters such as ?list= are kept. */
export default async function LibraryPage({ searchParams }: PageProps<"/library">) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams)) if (typeof v === "string") q.set(k, v);
  redirect(q.size ? `/books?${q}` : "/books");
}
