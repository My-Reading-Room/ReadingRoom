import Link from "next/link";
import { z } from "zod";

import { fetchAllRows } from "@/data/fetch-all";
import { requireUser } from "@/utils/supabase/server";
import { ShelfSettings } from "./ShelfSettings";

export default async function PersonalShelvesPage({ searchParams }: PageProps<"/library/shelves">) {
  const { supabase, claims } = await requireUser();
  const params = await searchParams;
  const selection = z.guid().safeParse(params.shelf);
  const shelves = await fetchAllRows((from, to) =>
    supabase
      .from("personal_shelves")
      .select("*")
      .eq("user_id", claims.sub)
      .order("sort_order")
      .order("name")
      .order("id")
      .range(from, to),
  );
  const visible = shelves.filter((s) => !s.hidden || params.hidden === "1");
  const active = visible.find((s) => selection.success && s.id === selection.data) ?? visible[0];
  const members = active
    ? await fetchAllRows((from, to) =>
        supabase
          .from("personal_shelf_books")
          .select("*")
          .eq("shelf_id", active.id)
          .order("source_position", { nullsFirst: false })
          .order("book_id")
          .range(from, to),
      )
    : [];
  const books = new Map<string, { title: string; author: string }>();
  for (let offset = 0; offset < members.length; offset += 75) {
    const { data, error } = await supabase
      .from("user_books")
      .select("id,title,author")
      .eq("user_id", claims.sub)
      .in(
        "id",
        members.slice(offset, offset + 75).map((m) => m.book_id),
      );
    if (error) throw new Error("Could not load the books on this shelf.");
    for (const b of data ?? []) books.set(b.id, b);
  }
  return (
    <>
      <Link className="back-link" href="/library">
        ← My Library
      </Link>
      <h1 className="heading">Personal shelves</h1>
      <p className="subtitle">
        Your Goodreads shelves, with original book positions where the export supplied them.
      </p>
      <div className="toolbar">
        {visible.map((s) => (
          <Link
            key={s.id}
            className={s.id === active?.id ? "btn selected" : "btn"}
            href={`/library/shelves?shelf=${s.id}${params.hidden === "1" ? "&hidden=1" : ""}`}
          >
            {s.name}
            {s.hidden ? " · Hidden" : ""}
          </Link>
        ))}
        <Link
          className="btn"
          href={params.hidden === "1" ? "/library/shelves" : "/library/shelves?hidden=1"}
        >
          {params.hidden === "1" ? "Hide hidden shelves" : "Show hidden shelves"}
        </Link>
      </div>
      {active ? (
        <section className="card settings-row">
          <h2 className="section-title">{active.name}</h2>
          <ShelfSettings
            key={active.id + active.name + active.sort_order + active.hidden}
            shelf={active}
          />
          {members.length ? (
            <ul>
              {members.map((member) => {
                const book = books.get(member.book_id);
                return (
                  book && (
                    <li key={member.book_id}>
                      <Link href={`/books/${member.book_id}`}>{book.title}</Link> · {book.author}
                      {member.source_position ? ` · Goodreads #${member.source_position}` : ""}
                    </li>
                  )
                );
              })}
            </ul>
          ) : (
            <p className="tiny">No books on this shelf.</p>
          )}
        </section>
      ) : (
        <p>
          No visible shelves. <Link href="/library/import">Review a Goodreads CSV import</Link> to
          add shelves.
        </p>
      )}
    </>
  );
}
