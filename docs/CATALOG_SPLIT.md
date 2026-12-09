# Catalog split: works and editions (#19)

**Status:** implemented on `feat/catalog-split`. Database: `20261209000000_catalog_split.sql`, `20261209010000_catalog_writer.sql`. App: reads use `library_books`; writes go through `src/utils/supabase/book-writes.ts`. The only code with the secret key is `src/utils/supabase/catalog.ts`.
**Scope:** the incremental option agreed on 2026-12-08. Shared `works` and `editions`, `external_ids`, `user_books.edition_id`, and a compatibility view. Re-reads and goal counting are unchanged.
**Order:**

1. **Retire chapter maps** (separate, smaller PR first; see section 8a).
2. **This catalog split.**
3. **The PR #51 features**, brought back afterwards, because several of them (edition switching, Goodreads IDs, series, session edition snapshots) build on whichever book model is in place.

## 1. What production holds (2026-12-08)

The numbers come from read-only aggregate queries against `ReadingRoom`. The #19 issue text predates this data and is out of date.

| Fact | Value | Consequence |
|---|---|---|
| Readers / `user_books` | 4 / 1,599 (916, 306, 253, 124) | A real data migration, but small enough to verify row by row |
| Books with an ISBN | 1,445 (1,430 ISBN-13, 14 ISBN-10, 1 invalid) | ISBN-13 is the main match key. ISBN-10 is converted with the existing `chapter_isbn13()` |
| ISBNs held by more than one reader | 104 (max 3 readers) | Sharing removes about 110 duplicate rows |
| Shared ISBNs where readers' fields disagree | 1 of 104 | The data is consistent, so few per-reader overrides will be needed |
| Same title and author, different ISBN, across readers | 20 | Different editions of one work. Only an Open Library work key can link them automatically |
| Open Library `work_key` / `edition_key` | 267 / 180 (0 Google) | Backfill these into `external_ids` |
| Same ISBN twice for one reader | 0 | `unique (user_id, edition_id)` is safe to add |
| `series_name` set / title still carries `(Series, #N)` | 255 / 522 | Series moves to `works`. Parsing titles is app work, not part of this migration |
| `chapter_boundaries` / `shared_chapter_maps` rows, chapter-logged sessions | 0 / 0 / 0 (ReadingRoomDev also 0 / 0 / 0) | Chapters are retired before the split (section 8a) |
| `asin`, `height_mm` present | 0, 0 | Moved, but no data to carry over |
| Audio bindings (Audible, Audio CD, Audiobook) | 16 | `editions.format` gets `audio`. Audio stays a session mode for now |
| Covers outside the allowlist (gstatic, shopify) | 4 | They aren't rendered today. They stay as per-reader overrides and never enter the shared catalog |
| Multi-pass `read_history` | 9 books | Unchanged (out of scope) |

**Threat model.** Public sign-up is enabled and the repository is public, so a stranger can create an account and call any RPC that `authenticated` is allowed to call, directly through PostgREST. The design below assumes that.

## 2. Schema

```
works        id, title (nullable), original_published_year, description,
             series_name, series_number, series_total, series_total_source, series_source_url
editions     id, work_id → works, title (nullable), author, isbn13 (unique where not null),
             format, binding, publisher, edition_year, published_year,
             page_count, cover_url, height_mm, thickness_mm, asin
external_ids source, external_id, work_id | edition_id   pk (source, external_id)
             sources: openlibrary_work, openlibrary_edition, googlebooks (provider-verified only)
user_books   + edition_id → editions (not null after backfill), unique (user_id, edition_id)
             catalog columns become per-reader overrides (section 4)
reading_sessions + edition_id → editions (set from the book on insert)
```

- **`author` stays a single text column on `editions`.** A `people` table plus contributor tables would start empty: no import path stores translators today, and `Additional Authors` is dropped on import. Splitting the current `author` strings would be guesswork. Add those tables when an importer has translator data to write.
- **`format`** is normalized (`hardcover`, `paperback`, `mass_market`, `ebook`, `audio`, `other`). `binding` keeps the raw Goodreads or provider text, which today has 16 spellings.
- **`reading_sessions.edition_id`** records which printing a session's page numbers refer to. It replaces PR #51's `reading_session_editions` JSON snapshot table and its `progress_edition_revision` trigger with a single foreign key.
- **Goodreads Book Ids are per reader, not shared.** They come from a reader-supplied CSV, so nothing verifies them. As a shared matching key, a crafted CSV could link someone else's Goodreads id to the wrong book, and their next import would match it. They belong on `user_books` (PR #51's `goodreads_book_id`), where they still make a re-import update instead of duplicate.
- **Titles are nullable on shared rows.** An edition created from an identifier with no provider data (a CSV ISBN the providers don't know) holds only the identifier; the reader's values are their overrides. A later provider lookup fills the blanks.
- **Catalog tables have no per-user columns** (no `created_by`, `added_by` or counts) and expose no timestamps to readers, as the original Schema Design note requires.

## 3. Who can read and write the catalog

### Reads

Row-level security on `works`, `editions` and `external_ids` lets a reader see a row only when a `user_books` row they can already see points to it. Visibility therefore follows the existing library rules exactly: you see your own books' catalog rows, plus those of readers who have shared their full library with you. There is no blanket `select` grant, so the catalog cannot be used to list what others own.

### Writes

The decision needed is how shared catalog rows get written.

A `SECURITY DEFINER` find-or-create function granted to `authenticated` (the draft's plan) doesn't prevent tampering. A stranger could call it directly with ISBN *X* and a made-up title. The next real reader who adds *X* would then be matched to the bad row. Checks inside Postgres can't tell whether a payload came from our server action or from a hand-made request.

**Decided: only text from a provider lookup reaches shared rows.**

- **Search is unchanged.** Readers still search by title or author. The server queries the providers, and each result carries an identifier.
- **The server fetches the book data itself.** When a reader picks a result, the browser submits only that identifier: an ISBN, an Open Library key, or a Google Books ID. (Today `library/add` accepts the whole book object from the browser.) The server fetches the metadata from Open Library, Google Books or List Of Books, then writes the shared row using a Supabase secret key. That key lives only in a `server-only` module whose single job is calling catalog write functions. Those functions are granted to `service_role` and not to `authenticated`.
- **Text a reader types or imports goes to their own book.** That includes manual entries, Goodreads CSV values and corrections. These values are stored as overrides on that reader's `user_books` row (section 4), so no reader can change what another reader sees.
- **Manual books with no identifier** get their own edition with no identifiers. Nothing can match against it, so it stays effectively private.
- **Provider data fills blanks and never overwrites** values already on a shared row.
- **An identifier without provider data** (for example a Goodreads CSV ISBN that neither provider knows) creates an edition that holds only the identifier, no text. Sharing a bare identifier gives an attacker nothing to plant.

**The precise rule: a shared row only receives provider data fetched by that row's own identifier.**

- **Add from search** follows the rule. The browser sends only the result's identifiers (`catalogRef` in `library/add/actions.ts`), and the server fetches the book again (`fetchCatalogBook`), following Open Library merge redirects so canonical keys are stored.
- **Lookups found by search stay the reader's overrides:**
  - List Of Books series lookups by series name or title;
  - import enrichment that searches by title/author;
  - metadata suggestions sent back by the browser.

  Their search terms come from the reader's own overridable values, so a reader could steer them to the wrong book. Such a lookup may still pick an identifier for the reader's own copy (an edition switch), which affects nobody else.
- **Picking a work** rather than an edition gives the copy its own unmatchable edition under the shared work, found by its Open Library work key. The search result's ISBN belongs to an arbitrary printing and is not used.

The writer is `catalog_resolve_edition(p_ids, p_meta)`. It matches an external edition id first, then the ISBN-13, never on title. It serializes concurrent calls for one ISBN and validates identifier formats. It drops covers outside the allowlist.

This also mostly closes the "does anyone own ISBN *X*?" leak. A newly created row and an existing one contain the same provider data and no timestamps. What remains: an edition backfilled from a reader's import may hold values a fresh provider lookup wouldn't return. That's a weak signal and is accepted.

Cost: a new server secret, `SUPABASE_SECRET_KEY`. It is not in `.env.local` or in Vercel yet; the existing Supabase key is the publishable one.

- **Production:** a secret key created for ReadingRoom.
- **Preview:** a separate secret key created for ReadingRoomDev.
- **Local development:** the local stack's key, from `supabase status`.

Each key is named for the app so it can be revoked and rotated on its own. The schema test "signed-in readers can call every non-trigger function" needs an explicit allowlist for the `service_role`-only functions.

**Alternative: share identity only.** The shared tables hold only identifiers and how they group (`isbn13`, external IDs, `work_id`), and every descriptive field stays on `user_books` as it does today. This needs no secret key and leaves nothing to tamper with. But each reader keeps their own copy of all book data, and "series on works" would quietly become per-reader again. Choose this if adding a server secret is unacceptable for now.

## 4. Per-reader overrides

The existing descriptive columns on `user_books` (`title`, `author`, `page_count`, `publisher`, `binding`, years, `cover_url`, `description`, series fields, dimensions) are renamed `*_override` and made nullable. Null means "use the catalog value". The view (section 5) shows the override when there is one, otherwise the catalog value.

- **When a reader saves the book form,** only fields that differ from the catalog are stored, so a catalog correction still reaches readers who never changed that field.
- **Changing an identifier** (ISBN, ASIN, Open Library key) means a different printing. The server resolves the new identifier to an edition and points `edition_id` at it. The `user_books.id` stays the same, so sessions, history, review and shelf position all stay. This is the "move a copy to another edition and keep its history" requirement from #19, and what PR #51's `EditionSwitch` will be rebuilt on.
- **`genres`** stay personal on `user_books` (decided). Per-reader series display preferences use PR #51's `series_preferences` once it's brought back.
- **Validation:** override columns keep today's CHECK constraints. `cover_url_override` is held to the cover allowlist when rendered, which is today's behaviour (#9).

## 5. Compatibility view

`public.library_books` (`security_invoker = true`) is `user_books` joined to `editions` and `works`. It exposes each catalog column under its **current name**, showing the override when set and the catalog value otherwise, plus `edition_id`, `work_id`, `isbn` (the edition's ISBN-13), `work_key` and `edition_key` (from `external_ids`).

- Reads change `from("user_books")` to `from("library_books")`, and the `UserBook` type stays mostly the same. There are 13 files with direct `user_books` queries on `develop`. The roughly 140 files that use catalog fields don't change.
- **Writes are the real work:**
  - add (`library/add`), import (`library/import`) and lookup/enrichment (`books/[id]/lookup-actions`) go through the catalog resolver;
  - the book edit form maps fields to overrides, or to an edition switch for identifier changes;
  - export (`/api/export`) reads from the view.
- **`validate_reading_session`** reads the effective page count (override, else edition) and records the session's `edition_id`, which readers cannot change. It is the only SQL function left that reads a catalog column once chapters are retired. `get_viewable_profile_summaries` reads no catalog columns and is unchanged.

## 6. Data migration (one transaction)

The Supabase CLI runs a migration file **without** a transaction, so the file has its own `begin`/`commit`. It also locks `user_books` and `reading_sessions` while it runs.

1. Create the tables, indexes, policies and grants above.
2. **Editions from ISBNs.** Group books by `normalize_isbn13(isbn)` (ISBN-10s are converted, invalid values dropped). For each ISBN, create one edition with the most common non-null value per field across its owners (ties go to value order). The one conflicting ISBN is handled by this rule plus overrides.
3. **Editions without an ISBN** (about 155 books, counting the invalid one): books sharing an Open Library edition key share an edition (16 such groups in production). Every other book gets its own edition, never merged, even when titles match (the "never auto-merge on fuzzy matches" rule).
4. **Works.** Editions whose books share an Open Library `work_key` share a work. Every other edition gets its own work. Merging works by the same normalized title and author (the 20 cross-reader pairs) becomes a reviewable suggestion later, not part of the migration.
5. **External IDs** from `work_key` and `edition_key`. A key that would point at two rows is skipped. Production has none. If one appears, the step 8 check aborts rather than lose a book's key.
6. Set `user_books.edition_id`, then `reading_sessions.edition_id` from each session's book.
7. **Overrides.** Rename the columns. Then set a value to null wherever it equals the catalog value, so only genuine differences remain (expected to be a handful).
8. **Checks that abort the transaction:**
   - every book has an `edition_id`;
   - the book count is unchanged;
   - every non-empty value a book held comes through the view unchanged, field by field;
   - every Open Library or Google key a book held is still attached to its edition or work;
   - every session points at its book's edition.

   **One visible change:** a field a reader left **blank** may now show the value from another copy of the same edition or work. That's the point of sharing. It means one reader's earlier entry (for example a series name or description) can appear on another reader's copy of the same book.

The backfill copies existing readers' data straight into the catalog, without fetching from providers. It's a one-time step during the migration, run by the migration owner on data from the current readers. From then on, only provider data is written to shared rows.

## 7. Testing

- **pgTAP:**
  - row-level security on the new tables, with three users: own, full share, summary share, and stranger;
  - a stranger can't see or list catalog rows they don't reference;
  - `authenticated` can't insert into or update the catalog, or call the `service_role` functions;
  - overrides never leak into another reader's view.
- **Migration rehearsal:** `supabase/rehearsal/` builds synthetic data shaped like production, and the migration then runs on it inside a rolled-back transaction. The data has 4 readers with 916/306/253/124 books, 104 shared ISBNs, one conflicting group, ISBN-10s, an invalid ISBN, books with only an Open Library key, and covers outside the allowlist. No real data is copied, as #19 asks. Result on 2026-12-08: 1,598 books became 1,473 editions and 1,292 works, with 12 books needing overrides. Deliberately injected faults (a dropped title override, a lost edition key) and conflicting work keys inside an ISBN group were each caught by the step 8 check, which aborted.
- **App:** Vitest for the override/effective-value logic and the edition-switch plan. Browser checks of add, import, edit, edition switch and export against local Supabase.
- **CI:** migrations from scratch, `db lint`, `db test`, lint, types, build.

## 8. Not in this change

These are deferred: `read_throughs` (keep `read_history` and `read_number`), `people` and contributor tables, audio as an edition (`duration_minutes`), counting goals by distinct work, title series parsing, and work merging. None of them is blocked by this schema.

## 8a. Retiring chapter maps (the PR before this one)

PR #51 removes chapter authoring. Production and ReadingRoomDev hold no chapter maps and no chapter-logged sessions, so chapters are removed completely rather than kept for old data. Doing this first keeps the catalog split from rewriting five chapter functions it would then delete.

**Database.** The migration first checks that no data exists and aborts if any appears:

```sql
exists (select 1 from chapter_boundaries)
or exists (select 1 from shared_chapter_maps)
or exists (select 1 from reading_sessions where log_type = 'chapters')
```

Then it drops:

- the `chapter_boundaries` and `shared_chapter_maps` tables;
- the functions `replace_book_chapter_map`, `publish_chapter_map`, `withdraw_chapter_map`, `get_shared_chapter_maps`, `validate_chapter_boundary` and `chapter_isbn13`;
- `reading_sessions.chapter_from` and `chapter_to`, and the `chapters` branch of `valid_reading_session_fields`.

`chapter_isbn13` is kept, renamed `normalize_isbn13`, because the catalog split uses it.

**App:**

- **Removed:** the chapter tab, the contents photo scanner, the chapter actions and hooks, and `chapter-edits` / `chapter-sourcing`.
- **Changed:** session logging by chapter, and the chapter mentions in export, Replay and the RLS tests.

PR #51's `legacy-chapter-policy.ts` (keeping old chapter logs editable) is then unnecessary.

## 9. Decisions (2026-12-08)

1. **Write model:** provider-only writes using a server secret key.
2. **`SUPABASE_SECRET_KEY`:** needs creating in Supabase and adding to Vercel (Production and Preview), which is under Cy's account. It is needed before this change is deployed, not to build it, because local development uses the local stack's key.
3. **Chapter maps:** removed completely, in a separate PR before this one (section 8a).
