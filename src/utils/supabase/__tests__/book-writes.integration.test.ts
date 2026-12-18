// Book writes against a real local Supabase stack (#19): row-level security,
// the service-role catalog writer and the library_books view together.
// Runs only when pointed at the local stack, e.g.:
//   eval "$(supabase status -o env | sed 's/^/export LOCAL_/')"
//   RUN_DB_INTEGRATION=1 npx vitest run book-writes.integration
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

import type { AppDatabase } from "@/types/app-database";

const url = process.env.LOCAL_API_URL ?? "";
const publishable = process.env.LOCAL_PUBLISHABLE_KEY ?? "";
const secret = process.env.LOCAL_SECRET_KEY ?? "";
const enabled =
  process.env.RUN_DB_INTEGRATION === "1" && /^http:\/\/127\.0\.0\.1:/.test(url) && !!secret;

type Client = SupabaseClient<AppDatabase>;
type Writes = typeof import("../book-writes");

describe.skipIf(!enabled)("book writes on the local stack", () => {
  const admin = () =>
    createClient<AppDatabase>(url, secret, { auth: { persistSession: false } });
  const users: string[] = [];
  let writes: Writes;
  let readerA: { client: Client; id: string };
  let readerB: { client: Client; id: string };

  async function reader(name: string) {
    const email = `${name}-${crypto.randomUUID()}@integration.test`;
    const password = crypto.randomUUID();
    const { data, error } = await admin().auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: name },
    });
    if (error || !data.user) throw error;
    users.push(data.user.id);
    const client = createClient<AppDatabase>(url, publishable, { auth: { persistSession: false } });
    await client.auth.signInWithPassword({ email, password });
    return { client, id: data.user.id };
  }

  const view = async (r: { client: Client }, id: string) =>
    (await r.client.from("library_books").select("*").eq("id", id).maybeSingle()).data;
  const isbn = () => `9790${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  const valid13 = (twelve: string) =>
    twelve +
    ((10 -
      ([...twelve].reduce((n, d, i) => n + Number(d) * (i % 2 ? 3 : 1), 0) % 10)) %
      10);

  beforeAll(async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", url);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", publishable);
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
    // Read at call time, and unstubEnvs resets stubs before each test.
    process.env.SUPABASE_SECRET_KEY = secret;
    writes = await import("../book-writes");
    readerA = await reader("a");
    readerB = await reader("b");
  });
  afterAll(async () => {
    delete process.env.SUPABASE_SECRET_KEY;
    for (const id of users) await admin().auth.admin.deleteUser(id);
  });

  test("a book without identifiers gets a private edition nobody else can see", async () => {
    const id = crypto.randomUUID();
    const result = await writes.addBook(readerA.client as never, readerA.id, {
      id,
      title: "Private zine",
      author: "Me",
      status: "tbr",
    });
    expect(result).toEqual({});
    const book = await view(readerA, id);
    expect(book).toMatchObject({ title: "Private zine", author: "Me", isbn: null });
    const { data: seen } = await readerB.client.from("editions").select("id").eq("id", book!.edition_id);
    expect(seen).toEqual([]);
  });

  test("two readers share an ISBN's edition but keep their own text", async () => {
    const shared = valid13(isbn().slice(0, 12));
    const a = crypto.randomUUID(),
      b = crypto.randomUUID();
    await writes.addBook(readerA.client as never, readerA.id, { id: a, title: "A's title", isbn: shared, page_count: 300 });
    await writes.addBook(readerB.client as never, readerB.id, { id: b, title: "B's title", isbn: shared, page_count: 310 });
    const [bookA, bookB] = [await view(readerA, a), await view(readerB, b)];
    expect(bookA!.edition_id).toBe(bookB!.edition_id);
    expect(bookA).toMatchObject({ title: "A's title", page_count: 300, isbn: shared });
    expect(bookB).toMatchObject({ title: "B's title", page_count: 310 });
    // Reader-supplied text never reached the shared edition.
    const { data: edition } = await admin().from("editions").select("title,page_count").eq("id", bookA!.edition_id).single();
    expect(edition).toEqual({ title: null, page_count: null });
  });

  test("provider data fills the shared edition; matching values are not overrides", async () => {
    const id = crypto.randomUUID();
    const code = valid13(isbn().slice(0, 12));
    await writes.addBook(
      readerA.client as never,
      readerA.id,
      { id, title: "Catalog Title", author: "Provider Author", isbn: code, page_count: 412 },
      { ids: { isbn: code }, meta: { title: "Catalog Title", author: "Provider Author", page_count: 400 } },
    );
    expect(await view(readerA, id)).toMatchObject({ title: "Catalog Title", page_count: 412 });
    const { data: row } = await admin().from("user_books").select("title_override,page_count_override").eq("id", id).single();
    expect(row).toEqual({ title_override: null, page_count_override: 412 });
  });

  test("changing the ISBN moves the copy to another edition and keeps its values and sessions", async () => {
    const id = crypto.randomUUID();
    await writes.addBook(readerA.client as never, readerA.id, { id, title: "Moving book", page_count: 200, status: "reading" });
    const logged = (await view(readerA, id))!;
    const { error: logError } = await readerA.client.rpc("save_reading_session", {
      p_book_id: id,
      p_expected_updated_at: logged.updated_at,
      p_session: { session_date: "2026-12-01", duration_minutes: 10, log_type: "pages",
        activity_mode: "reading", pages_read: 10, start_page: 0, end_page: 10, read_number: 1 },
      p_current_page: 10,
      p_status: "reading",
      p_started_on: "2026-12-01",
    });
    expect(logError).toBeNull();
    const before = (await view(readerA, id))!;
    const target = valid13(isbn().slice(0, 12));
    expect(await writes.saveBook(readerA.client as never, readerA.id, before, { isbn: target })).toEqual({});
    const after = (await view(readerA, id))!;
    expect(after.edition_id).not.toBe(before.edition_id);
    expect(after).toMatchObject({ title: "Moving book", page_count: 200, isbn: target });
    const { data: session } = await readerA.client.from("reading_sessions").select("edition_id").eq("user_book_id", id).single();
    expect(session!.edition_id).toBe(before.edition_id);
  });

  test("a reader cannot hold the same edition twice", async () => {
    const code = valid13(isbn().slice(0, 12));
    await writes.addBook(readerA.client as never, readerA.id, { id: crypto.randomUUID(), title: "One", isbn: code });
    expect(await writes.addBook(readerA.client as never, readerA.id, { id: crypto.randomUUID(), title: "Two", isbn: code })).toEqual({
      error: "That edition is already in your library.",
    });
  });

  test("another reader's save changes nothing", async () => {
    const id = crypto.randomUUID();
    await writes.addBook(readerA.client as never, readerA.id, { id, title: "Mine" });
    const book = (await view(readerA, id))!;
    await writes.saveBook(readerB.client as never, readerB.id, book, { title: "Hijacked", status: "dnf" });
    expect(await view(readerA, id)).toMatchObject({ title: "Mine", status: "tbr" });
  });

  test("a book's note is saved privately: a friend sees the book, not the note", async () => {
    const id = crypto.randomUUID();
    await writes.addBook(readerA.client as never, readerA.id, { id, title: "Noted", notes: "Only mine" });
    expect((await view(readerA, id))!.notes).toBe("Only mine");
    const book = (await view(readerA, id))!;
    expect(await writes.saveBook(readerA.client as never, readerA.id, book, { notes: "Edited" })).toEqual({});
    expect((await view(readerA, id))!.notes).toBe("Edited");
    const [low, high] = [readerA.id, readerB.id].sort();
    await admin().from("friendships").insert({ user_low: low, user_high: high, requested_by: readerB.id, state: "accepted" });
    const seen = await view(readerB, id);
    expect(seen?.title).toBe("Noted");
    expect(seen?.notes).toBe("");
    expect((await readerB.client.from("book_private_notes").select("note")).data).toEqual([]);
    await admin().from("friendships").delete().eq("user_low", low).eq("user_high", high);
  });

  test("signed-in readers cannot call the catalog writer", async () => {
    const { error } = await readerA.client.rpc("catalog_resolve_edition", {
      p_ids: { isbn: valid13(isbn().slice(0, 12)) },
      p_meta: { title: "Planted" },
    });
    expect(error?.code).toBe("42501");
  });
});
