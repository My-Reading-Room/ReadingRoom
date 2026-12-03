import { bookModeMinutes } from "./book-mode-minutes";
import type { ReadingSession, UserBook } from "./types";

/** Every book with a saved session is represented, even if every session lacks time.
 * The session argument defines the reporting window; minutes use recorded time
 * only and Read + Listen never double-counts. Rereads are combined per book. */
export function bookModeByBook(books: readonly UserBook[], sessions: readonly ReadingSession[]) {
  const byId = new Map(books.map((book) => [book.id, book]));
  const logs = new Map<string, ReadingSession[]>();
  for (const session of sessions) {
    if (!byId.has(session.user_book_id)) continue;
    const list = logs.get(session.user_book_id) ?? [];
    list.push(session);
    logs.set(session.user_book_id, list);
  }
  return [...logs].map(([id, rows]) => ({
    book: byId.get(id)!,
    sessionCount: rows.length,
    ...bookModeMinutes(rows),
  })).sort((a, b) =>
    a.book.title.localeCompare(b.book.title) ||
    String(a.book.author ?? "").localeCompare(String(b.book.author ?? "")) ||
    a.book.id.localeCompare(b.book.id),
  );
}
