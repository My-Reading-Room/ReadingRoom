import type { Database } from "./database";

type PublicSchema = Database["public"];
type LibraryBooksView = PublicSchema["Views"]["library_books"];

/**
 * The generated types, with the non-null columns Postgres can't infer through
 * coalesce() restored. In library_books, title ends in '' and author falls back
 * to editions.author (NOT NULL), so neither is ever null (#19).
 */
export type AppDatabase = Omit<Database, "public"> & {
  public: Omit<PublicSchema, "Views"> & {
    Views: Omit<PublicSchema["Views"], "library_books"> & {
      library_books: Omit<LibraryBooksView, "Row"> & {
        Row: Omit<LibraryBooksView["Row"], "title" | "author"> & { title: string; author: string };
      };
    };
  };
};
