import Link from "next/link";
import { getReaderEntries } from "@/data/reader-tools";
import type { BookSession } from "@/data/books";
import { forecastBook } from "@/lib/reader-tools";
import type { UserBook } from "@/lib/types";
import type { Tables } from "@/types/database";
import { requireUser } from "@/utils/supabase/server";
import { updateReaderTool } from "../../reader-tools/actions";
import { BookReviewEditor } from "./BookReviewEditor";

type Review = Tables<"book_reviews">;
const clean = (x: unknown) => (typeof x === "string" ? x : "");

export function ReviewContent({ review, excerpt = false }: { review: Review; excerpt?: boolean }) {
  const body = excerpt && review.body.length > 240 ? review.body.slice(0, 240) + "…" : review.body;
  return (
    <>
      {review.rating != null && <p>{Number(review.rating).toFixed(2)} ★</p>}
      {review.spoiler ? (
        <details>
          <summary>Reveal spoiler</summary>
          <p className="reader-prose">{body}</p>
        </details>
      ) : (
        <p className="reader-prose">{body}</p>
      )}
      {review.published_at && (
        <small>
          <time dateTime={review.updated_at}>{review.updated_at.slice(0, 10)}</time> · Shared review
        </small>
      )}
    </>
  );
}

export async function BookReview({ book, editable }: { book: UserBook; editable: boolean }) {
  const { supabase } = await requireUser();
  const { data: review, error } = await supabase
    .from("book_reviews")
    .select("*")
    .eq("book_id", book.id)
    .maybeSingle();
  if (error) return <p role="alert">Could not load this review.</p>;
  if (!editable && !review)
    return <p className="notice">There is no shared review for this book.</p>;
  return (
    <section className="card settings-row">
      <h2 className="section-title">{editable ? "Write a review" : "Book review"}</h2>
      {review && <ReviewContent review={review} />}
      {editable && <BookReviewEditor bookId={book.id} bookRating={book.rating} review={review} />}
    </section>
  );
}

export async function BookJournal({
  book,
  sessions,
  today,
  query,
}: {
  book: UserBook;
  sessions: BookSession[];
  today: string;
  query: string;
}) {
  const entries = (await getReaderEntries("journal"))
    .flatMap((row) => {
      const data = row.payload as Record<string, unknown> | null;
      return data?.book === book.id
        ? [
            {
              key: row.entry_key,
              date: clean(data.date),
              body: clean(data.body),
              mood: clean(data.mood),
              reference: clean(data.reference),
              entryType: clean(data.entryType),
              shared: data.shared === true,
              spoiler: data.spoiler === true,
              edition: clean(data.edition),
              session: clean(data.session),
              created: row.created_at,
            },
          ]
        : [];
    })
    .filter(
      (row) =>
        !query ||
        [row.body, row.mood, row.reference].some((v) =>
          v.toLowerCase().includes(query.toLowerCase()),
        ),
    )
    .sort((a, b) => b.date.localeCompare(a.date) || b.created.localeCompare(a.created));
  const fields = (entry?: (typeof entries)[number]) => (
    <>
      <input type="hidden" name="kind" value="journal" />
      <input type="hidden" name="book" value={book.id} />
      {entry && <input type="hidden" name="key" value={entry.key} />}
      <label>
        Entry type{" "}
        <select className="select" name="entryType" defaultValue={entry?.entryType ?? "reflection"}>
          <option value="reflection">Reflection</option>
          <option value="highlight">Favorite passage</option>
        </select>
      </label>
      <label>
        Date{" "}
        <input
          className="input"
          type="date"
          name="date"
          defaultValue={entry?.date ?? today}
          max={today}
          required
        />
      </label>
      <label>
        Entry{" "}
        <textarea
          className="input"
          name="body"
          maxLength={8000}
          required
          defaultValue={entry?.body}
          rows={5}
        />
      </label>
      <label>
        Mood <input className="input" name="mood" maxLength={80} defaultValue={entry?.mood} />
      </label>
      <label>
        Page or chapter{" "}
        <input className="input" name="reference" maxLength={120} defaultValue={entry?.reference} />
      </label>
      <label>
        Reading session{" "}
        <select name="session" className="select" defaultValue={entry?.session ?? ""}>
          <option value="">Book only</option>
          {sessions
            .slice()
            .sort((a, b) => b.session_date.localeCompare(a.session_date))
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.session_date} · {s.duration_minutes} min · pass {s.read_number}
              </option>
            ))}
        </select>
      </label>
      <label className="inline">
        <input type="checkbox" name="shared" defaultChecked={entry?.shared} /> Share with readers
        who are accepted friends
      </label>
      <label className="inline">
        <input type="checkbox" name="spoiler" defaultChecked={entry?.spoiler} /> Contains spoilers
      </label>
      <div className="toolbar">
        <button className="btn primary">{entry ? "Save changes" : "Add private entry"}</button>
        {entry && (
          <button className="btn" name="operation" value="delete" formNoValidate>
            Delete entry
          </button>
        )}
      </div>
    </>
  );
  return (
    <section className="card settings-row">
      <h2 className="section-title">Private reading journal</h2>
      <p className="tiny">
        New entries are private. Sharing an entry makes it visible in this book’s journal to readers
        who are accepted friends.
      </p>
      <form action={`/books/${book.id}`} className="toolbar">
        <input type="hidden" name="tab" value="journal" />
        <label>
          Search journal <input className="input" name="q" type="search" defaultValue={query} />
        </label>
        <button className="btn">Search</button>
      </form>
      <details open={!entries.length && !query}>
        <summary>Add an entry</summary>
        <form className="formfield" action={updateReaderTool}>
          {fields()}
        </form>
      </details>
      {entries.map((entry) => (
        <article className="series-card" key={entry.key}>
          <h3 className="small-title">
            {entry.date} · {entry.entryType === "highlight" ? "Favorite passage" : "Reflection"}
          </h3>
          <p className="reader-prose">{entry.body}</p>
          <p className="tiny">{entry.shared ? "Shared · Accepted friends" : "Private"}</p>
          <p className="tiny">
            {[
              entry.mood,
              entry.reference,
              entry.edition ? `Edition ${entry.edition}` : "",
              `Saved ${entry.created.slice(0, 10)}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <details>
            <summary>Edit entry</summary>
            <form className="formfield" action={updateReaderTool}>
              {fields(entry)}
            </form>
          </details>
        </article>
      ))}
    </section>
  );
}

export async function BookPlan({
  book,
  sessions,
  today,
}: {
  book: UserBook;
  sessions: BookSession[];
  today: string;
}) {
  const { supabase, claims } = await requireUser();
  const [plan, archived] = await Promise.all([
    supabase
      .from("reader_tool_entries")
      .select("payload")
      .eq("user_id", claims.sub)
      .eq("kind", "plan")
      .eq("entry_key", book.id)
      .maybeSingle(),
    supabase.from("reading_session_editions").select("session_id").eq("user_book_id", book.id),
  ]);
  if (plan.error || archived.error) return <p role="alert">Could not load this reading plan.</p>;
  const excluded = new Set(archived.data.map((x) => x.session_id));
  const data = (plan.data?.payload ?? {}) as Record<string, unknown>;
  const minutes = Number(data.minutes) || 30,
    mode = clean(data.mode) || "reading",
    deadline = clean(data.deadline);
  const forecast = data.hidden
    ? null
    : forecastBook(
        book,
        sessions.filter((s) => !excluded.has(s.id)),
        today,
        minutes,
        mode,
        deadline,
      );
  return (
    <section className="card settings-row">
      <h2 className="section-title">Reading pace planner</h2>
      <p className="tiny">
        A range needs three measured sessions on separate days in the current pass and edition, plus
        a known current page and edition length.
      </p>
      {forecast ? (
        <>
          <p>
            At {minutes} minutes per day, estimated finish {forecast.earliest} to {forecast.latest}.
          </p>
          <p className="tiny">
            Based on {forecast.measuredSessions} recent sessions in the selected mode. Dates vary
            with pace.
          </p>
        </>
      ) : (
        <p>
          {data.hidden
            ? "Finish estimate hidden."
            : "Insufficient measured progress for a forecast."}
        </p>
      )}
      {forecast?.requiredMinutes != null && (
        <p>
          To finish by {deadline}, plan on about {forecast.requiredMinutes} min and{" "}
          {forecast.requiredPages} pages per day.
        </p>
      )}
      <form action={updateReaderTool} className="toolbar">
        <input type="hidden" name="kind" value="plan" />
        <input type="hidden" name="book" value={book.id} />
        <label>
          Minutes per day{" "}
          <input
            className="input"
            type="number"
            name="minutes"
            min={1}
            max={1440}
            defaultValue={minutes}
            required
          />
        </label>
        <label>
          Finish by{" "}
          <input
            className="input"
            type="date"
            min={today}
            name="deadline"
            defaultValue={deadline}
          />
        </label>
        <label>
          Activity mode{" "}
          <select className="select" name="mode" defaultValue={mode}>
            <option value="reading">Reading</option>
            <option value="audiobook">Audiobook page-equivalents</option>
            <option value="read_listen">Read + Listen</option>
          </select>
        </label>
        <label className="inline">
          <input type="checkbox" name="hidden" defaultChecked={data.hidden === true} /> Hide finish
          estimate
        </label>
        <button className="btn primary">Save reading plan</button>
      </form>
      <Link href={`/log?book=${book.id}`}>Log reading for this book</Link>
    </section>
  );
}

export async function SharedJournal({ book }: { book: UserBook }) {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("reader_tool_entries")
    .select("entry_key,payload")
    .eq("user_id", book.user_id)
    .eq("kind", "journal")
    .contains("payload", { book: book.id, shared: true })
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) return <p role="alert">Could not load shared entries.</p>;
  return (
    <section className="card settings-row">
      <h2 className="section-title">Shared journal</h2>
      {!data.length && <p>No journal entries have been shared for this book.</p>}
      {data.map((row) => {
        const entry = row.payload as Record<string, unknown>;
        return (
          <article key={row.entry_key} className="series-card">
            <h3 className="small-title">
              {clean(entry.date)} ·{" "}
              {entry.entryType === "highlight" ? "Favorite passage" : "Reflection"}
            </h3>
            {entry.spoiler ? (
              <details>
                <summary>Reveal spoiler</summary>
                <p className="reader-prose">{clean(entry.body)}</p>
              </details>
            ) : (
              <p className="reader-prose">{clean(entry.body)}</p>
            )}
          </article>
        );
      })}
    </section>
  );
}
