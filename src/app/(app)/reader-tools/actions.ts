"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { fetchAllRows } from "@/data/fetch-all";
import { parseHistoricalAnnualGoals } from "@/lib/historical-annual-goals";
import { parseGoodreadsActivity } from "@/lib/goodreads-activity";
import { isTrackingDate } from "@/lib/tracking-start";
import type { Json } from "@/types/database";
import { localToday } from "@/utils/local-today";
import { requireUser } from "@/utils/supabase/server";

type State = {
  error?: string;
  message?: string;
  preview?: ReturnType<typeof parseGoodreadsActivity>;
  goals?: { year: number; books: number }[];
  fingerprint?: string;
};
const guid = z.guid();
const date = z.string().refine(isTrackingDate);
const text = (limit: number) => z.string().trim().min(1).max(limit);
const numeric = (min: number, max: number) => z.coerce.number().int().min(min).max(max);
const formValue = (f: FormData, key: string) => String(f.get(key) ?? "").trim();

export async function importReaderHistory(_: State, form: FormData): Promise<State> {
  const { supabase, claims } = await requireUser();
  const file = form.get("file");
  if (!(file instanceof File) || !file.size || file.size > 700_000)
    return { error: "Choose a JSON export under 700 KB." };
  const commit = formValue(form, "intent-save") === "save";
  try {
    const contents = await file.text();
    const { createHash } = await import("node:crypto");
    const fingerprint = createHash("sha256").update(contents).digest("hex");
    if (commit && fingerprint !== formValue(form, "fingerprint"))
      return { error: "Preview this file before importing it." };
    const raw: unknown = JSON.parse(contents);
    if (formValue(form, "kind") === "goal") {
      const today = await localToday();
      const current = Number(today.slice(0, 4));
      const imported = parseHistoricalAnnualGoals(raw, current);
      const [legacy, saved] = await Promise.all([
        supabase.from("reading_goals").select("year").eq("user_id", claims.sub),
        supabase
          .from("reader_tool_entries")
          .select("entry_key")
          .eq("user_id", claims.sub)
          .eq("kind", "goal"),
      ]);
      if (legacy.error || saved.error) return { error: "Could not check existing goals." };
      const occupied = new Set([
        ...legacy.data.map((x) => x.year),
        ...saved.data
          .filter((x) => x.entry_key.startsWith("books:"))
          .map((x) => Number(x.entry_key.slice(6))),
      ]);
      const goals = imported.filter(({ year }) => !occupied.has(year));
      if (commit && goals.length) {
        const result = await supabase.from("reader_tool_entries").upsert(
          goals.map(({ year, books }) => ({
            user_id: claims.sub,
            kind: "goal",
            entry_key: `books:${year}`,
            payload: {
              metric: "books",
              target: books,
              date: `${year}-01-01`,
              source: "Imported annual goal",
            },
          })),
          { ignoreDuplicates: true },
        );
        if (result.error) return { error: "Could not import historical goals." };
        revalidatePath("/reader-tools");
      }
      return {
        goals,
        fingerprint,
        message: commit
          ? `Saved up to ${goals.length} missing historical goals.`
          : `${goals.length} missing historical goals available.`,
      };
    }
    const books = await fetchAllRows((from, to) =>
      supabase.from("user_books").select("*").eq("user_id", claims.sub).order("id").range(from, to),
    );
    const preview = parseGoodreadsActivity(raw, books);
    if (preview.length > 2000)
      return { error: "This export contains more than 2,000 supported events." };
    if (commit && preview.length) {
      const { error } = await supabase.from("reader_tool_entries").upsert(
        preview.map(({ key, ...payload }) => ({
          user_id: claims.sub,
          kind: "goodreads",
          entry_key: createHash("sha256").update(key).digest("hex"),
          payload,
        })),
        { ignoreDuplicates: true },
      );
      if (error) return { error: "Could not save the timeline." };
      revalidatePath("/reader-tools");
    }
    return {
      preview,
      fingerprint,
      message: commit
        ? "Timeline saved. Existing events were kept."
        : `${preview.length} supported events · ${preview.filter((p) => !p.bookId).length} without a library match`,
    };
  } catch (e) {
    return {
      error:
        e instanceof SyntaxError ? "This file is not valid JSON." : "Could not read this export.",
    };
  }
}

export async function updateReaderTool(form: FormData) {
  const kind = formValue(form, "kind");
  // Retired Read Next queue and both annual brackets are intentionally read-only
  // historical data. No remaining server action may create/delete their entries.
  if (!["journal", "plan", "goal", "goodreads"].includes(kind)) {
    redirect("/reader-tools?view=goal&error=This%20feature%20is%20no%20longer%20available");
  }
  const { supabase, claims } = await requireUser();
  const bookId = guid.safeParse(formValue(form, "book"));
  const path =
    kind === "journal" || kind === "plan"
      ? bookId.success
        ? `/books/${bookId.data}?tab=${kind}`
        : "/library"
      : `/reader-tools?view=${kind === "goodreads" ? "goodreads" : "goal"}`;
  function finish(message: string, failed = false): never {
    revalidatePath("/reader-tools");
    if (bookId.success) revalidatePath(`/books/${bookId.data}`);
    redirect(
      `${path}${path.includes("?") ? "&" : "?"}${failed ? "error" : "saved"}=${encodeURIComponent(message)}`,
    );
  }

  let key = formValue(form, "key");
  let payload: Json = null;
  const session = guid.safeParse(formValue(form, "session"));
  const today = await localToday();
  if (formValue(form, "operation") === "delete") {
    if (
      ![
        "journal",
        "plan",
        "goodreads",
        "goal",
      ].includes(kind) ||
      !key ||
      key.length > 180
    )
      return finish("Choose an item to remove.", true);
    const result = await supabase
      .from("reader_tool_entries")
      .delete()
      .eq("user_id", claims.sub)
      .eq("kind", kind)
      .eq("entry_key", key);
    return finish(result.error ? "Could not remove the item." : "Removed.", Boolean(result.error));
  }

  if (["journal", "plan"].includes(kind)) {
    if (!bookId.success) return finish("Choose one of your books.", true);
    const result = await supabase
      .from("user_books")
      .select("id,status,edition_key,isbn,progress_edition_revision")
      .eq("id", bookId.data)
      .eq("user_id", claims.sub)
      .maybeSingle();
    const book = result.data;
    if (!book) return finish("Choose one of your books.", true);
    if (kind === "journal") {
      if (session.success) {
        const existing = await supabase
          .from("reading_sessions")
          .select("id")
          .eq("id", session.data)
          .eq("user_book_id", book.id)
          .eq("user_id", claims.sub)
          .maybeSingle();
        if (!existing.data) return finish("That reading session is unavailable.", true);
      }
      const body = text(8000).safeParse(formValue(form, "body"));
      const day = date.safeParse(formValue(form, "date"));
      if (!body.success || !day.success || day.data > today)
        return finish("Enter an entry and a valid date.", true);
      key = guid.safeParse(key).data ?? crypto.randomUUID();
      const old = await supabase
        .from("reader_tool_entries")
        .select("payload")
        .eq("user_id", claims.sub)
        .eq("kind", kind)
        .eq("entry_key", key)
        .maybeSingle();
      if (old.error) return finish("Could not verify the existing journal entry.", true);
      const previous = old.data?.payload as { book?: string; edition?: string | null } | null;
      if (previous && previous.book !== book.id)
        return finish("This entry belongs to another book.", true);
      payload = {
        book: book.id,
        body: body.data,
        date: day.data,
        mood: formValue(form, "mood").slice(0, 80),
        reference: formValue(form, "reference").slice(0, 120),
        entryType: formValue(form, "entryType") === "highlight" ? "highlight" : "reflection",
        shared: form.has("shared"),
        spoiler: form.has("spoiler"),
        session: session.data ?? null,
        edition: previous
          ? (previous.edition ?? null)
          : book.isbn || book.edition_key || book.progress_edition_revision,
      };
    } else if (kind === "plan") {
      const minutes = numeric(1, 1440).safeParse(formValue(form, "minutes"));
      const deadline = formValue(form, "deadline");
      const mode = z
        .enum(["reading", "audiobook", "read_listen"])
        .safeParse(formValue(form, "mode"));
      if (
        !minutes.success ||
        !mode.success ||
        (deadline && (!isTrackingDate(deadline) || deadline < today))
      )
        return finish("Choose valid daily minutes and an optional future deadline.", true);
      key = book.id;
      payload = { minutes: minutes.data, deadline, mode: mode.data, hidden: form.has("hidden") };
    }
  } else if (kind === "goal") {
    const day = date.safeParse(formValue(form, "date"));
    const metric = z.enum(["books", "minutes", "pages"]).safeParse(formValue(form, "metric"));
    const target = numeric(1, 100000).safeParse(formValue(form, "target"));
    if (
      !day.success ||
      !metric.success ||
      !target.success ||
      (metric.data === "books" && target.data > 10000)
    )
      return finish("Choose a date, goal metric and positive target.", true);
    const anchor =
      metric.data === "books"
        ? day.data.slice(0, 4)
        : (await import("@/lib/insights-period")).weekStart(day.data);
    key = `${metric.data}:${anchor}`;
    payload = {
      metric: metric.data,
      date: day.data,
      target: target.data,
      source: "Entered by you",
    };
  } else return finish("Unknown reading tool.", true);

  const { error } = await supabase.from("reader_tool_entries").upsert({
    user_id: claims.sub,
    kind,
    entry_key: key,
    payload,
    updated_at: new Date().toISOString(),
  });
  finish(error ? "Could not save your changes." : "Saved.", Boolean(error));
}
