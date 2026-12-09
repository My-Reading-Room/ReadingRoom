# Catalog split: works and editions (#19)

**Status:** design agreed 2026-12-08. No SQL written yet.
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
works        id, title, original_published_year, description,
             series_name, series_number, series_total, series_total_source, series_source_url
editions     id, work_id → works, title, author, isbn13 (unique where not null),
             format, binding, publisher, edition_year, published_year,
             page_count, cover_url, height_mm, thickness_mm, asin
external_ids source, external_id, work_id | edition_id   pk (source, external_id)
             sources: openlibrary_work, openlibrary_edition, googlebooks, goodreads
user_books   + edition_id → editions (not null after backfill), unique (user_id, edition_id)
             catalog columns become per-reader overrides (section 4)
reading_sessions + edition_id → editions (set from the book on insert)
```

- **`author` stays a single text column on `editions`.** A `people` table plus contributor tables would start empty: no import path stores translators today, and `Additional Authors` is dropped on import. Splitting the current `author` strings would be guesswork. Add those tables when an importer has translator data to write.
- **`format`** is normalized (`hardcover`, `paperback`, `mass_market`, `ebook`, `audio`, `other`). `binding` keeps the raw Goodreads or provider text, which today has 16 spellings.
- **`reading_sessions.edition_id`** records which printing a session's page numbers refer to. It replaces PR #51's `reading_session_editions` JSON snapshot table and its `progress_edition_revision` trigger with a single foreign key.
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
- **`validate_reading_session`** reads the effective page count through a small `book_page_count(user_book_id)` helper. It is the only SQL function left that reads a catalog column once chapters are retired. `get_viewable_profile_summaries` reads no catalog columns and is unchanged.

## 6. Data migration (one transaction)

1. Create the tables, indexes, policies and grants above.
2. **Editions from ISBNs.** Group books by `chapter_isbn13(isbn)`. For each ISBN, create one edition with the most common non-null value per field across its owners (ties go to the earliest-created book). The one conflicting ISBN is handled by this rule plus overrides.
3. **Editions without an ISBN** (about 155 books, counting the invalid one): one edition per book, never merged, even when titles match (the "never auto-merge on fuzzy matches" rule).
4. **Works.** Editions whose books share an Open Library `work_key` share a work. Every other edition gets its own work. Merging works by the same normalized title and author (the 20 cross-reader pairs) becomes a reviewable suggestion later, not part of the migration.
5. **External IDs** from `work_key` and `edition_key`. Where one key appears on books in conflicting groups, it is skipped and listed in the migration report.
6. Set `user_books.edition_id`, then `reading_sessions.edition_id` from each session's book.
7. **Overrides.** Rename the columns. Then set a value to null wherever it equals the catalog value, so only genuine differences remain (expected to be a handful).
8. **Checks that abort the transaction:**
   - every book has an `edition_id`;
   - for every book, the view returns exactly the values `user_books` held before the migration, field by field;
   - the book, session and per-reader counts are unchanged.

The backfill copies existing readers' data straight into the catalog, without fetching from providers. It's a one-time step during the migration, run by the migration owner on data from the current readers. From then on, only provider data is written to shared rows.

## 7. Testing

- **pgTAP:**
  - row-level security on the new tables, with three users: own, full share, summary share, and stranger;
  - a stranger can't see or list catalog rows they don't reference;
  - `authenticated` can't insert into or update the catalog, or call the `service_role` functions;
  - overrides never leak into another reader's view.
- **Migration rehearsal:** the migration runs on local Supabase from the baseline, then against an **anonymized** copy shaped like production: real ISBN groupings and field-conflict patterns, synthetic titles and users. Copying real libraries to dev machines is avoided, as #19 asks. The step 8 equality check is the proof.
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
