# My Reading Room — Library Foundation, Reading Progress, and Community Rooms

**Implementation date:** November 24, 2026. **Scope:** local-only code and migration; no cloud data was changed. This patch extends the supplied v3 social-refresh source. It does **not** create demonstration users or test records.

## What's implemented

### Goodreads: two primary, review-first workflows

Under **My Library → Import from Goodreads**:

1. **Goodreads CSV** establishes the library and its existing ratings, statuses, dates, custom shelves, and metadata. The supplemental JSON inputs were removed from this form so the CSV is clearly the foundation. Existing CSV review/matching protections remain. Review all proposals before applying. The CSV importer does not publish reviews or import private notes.
2. **Recover Missing Reading Dates** accepts `reading_sessions.json` for historical start/finish dates and `activity.json` for **Want to Read** events/TBR dates. It can be run on an already-imported library without reimporting the CSV. Its server-side plan is fill-only: it proposes changes solely to absent `started_on`, `finished_on`, and `tbr_added_on` values. It never changes existing dates, statuses, ratings, pages, logs, notes or reviews. Missing completion dates are filled only when one reliable completed pass is found. Multiple completed passes, conflicting editions and ambiguous date relationships are skipped; a review screen lists skipped records. Repeat imports are idempotent.
3. The previous edition, series, genre, and catalog operations still exist inside **Advanced metadata tools**, collapsed by default. They are **not** mixed into either foundation workflow.

Only provide the reading-specific JSON files, **not the full Goodreads account ZIP**, which can contain personal/sensitive records unrelated to the app.

### Percentage-estimated pages

- `log_type='percent'` sessions keep their generated `estimated_pages` as an **estimated page equivalent**. Do not double-count even if a legacy row unexpectedly also has `pages_read`.
- **Goals, Insights, reader tools, friend comparison and Reading Replay** include measured plus estimated page progress and show approximate labels/breakdowns. Time-only sessions count toward reading minutes, streaks, and active days but not page progress.
- **Speed never uses percent or time-only session quantities, including their duration.** Reading-speed calculations continue to use only exact page sessions. Measured-only submetrics remain separate.
- New optional `progress_pages` challenge metric counts measured pages plus estimated page equivalents with an explicit approximate designation; the existing `tracked_pages` metric remains exact/measured-only. Challenge score rules are server-enforced.
- Existing percent-progress calculation, edition revision, overlap prevention and session-editing behavior remain as supplied; no migration alters the `estimated_pages` generated column.

### Book Group microsite

- Private Book of the Month nominations (max three per user/month), one vote per member per month, visible voting shares, and host confirmation after a vote.
- Members-only discussion threads, replies, reactions, category labels and spoiler-masked titles, text and replies. Authors and hosts can delete messages.
- Protected membership checks and grants using dedicated Supabase RPCs rather than direct table access; private book lists, sessions and reading notes are not exposed in forum payloads.
- Existing group roster, invitations, flexible challenges and management retained.
- Trophy Shelf and **group challenge recap by month and year** based on finalized, opted-in competition results. No fabricated awards and no exposure of raw logs.

### Challenge matchup rooms

- New `/challenges/[id]` dedicated page: personalized header, actual contestants, current/final scores, standings, score-aligned daily cumulative chart for supported metrics, supportive reactions/comments, rematch invitation for 1v1, and lifetime wins/losses/ties for finalized matches.
- Maintains group context after posting a message or cheer.
- Historical / current-day / future flexible dates remain supported from the previous release.

## Still not included

- A public/global group forum, real-time chat, scheduled group notifications or activity-feed posts.
- Automatically calculated personal reading-phenotype awards from private member activity. These require an explicit opt-in/privacy model, robust eligibility thresholds and their own scheduled/finalization process.
- A full group replay based on all members' books and logs, book-by-book read-along milestones, or notifications; the implemented recaps use **closed group challenge outcomes only**.
- Automatic cover/edition lookup for nominated book titles; the Book of the Month cover is an editorial text illustration and does not imply a verified edition.
- Automated lead-change notifications or push alerts. Matchup charts show only qualifying dates and metrics.

## Database migration — local only

1. Back up the **local** database first. Do not reset or recreate the existing three test accounts.
2. Ensure the supplied previous migration `20261124000000_flexible_reading_competition_dates.sql` and earlier batches are already applied.
3. Apply the new migration in order: **`supabase/migrations/20261124010000_group_club_matchups_progress.sql`** with the installed Supabase CLI targeting the **local** instance (e.g. `supabase migration up --local` in an appropriately configured Supabase project). **Do not run `supabase db reset`**; do not push these migrations to remote Supabase until local verification succeeds.
4. Use a clean, platform-correct install of dependencies (`npm ci`), since previously supplied Windows `node_modules` is not portable. Start the local app with your usual local `.env.local` configuration and `npm run dev`.
5. After migrating, use the three real local accounts to test: join the same group, each nominate a title, change votes, select a month pick as host, create a spoiler thread and replies, check a nonmember cannot view them, run a percentage session, create `progress_pages` and exact-page challenges, cheer, complete or finalize an event, view its trophy and monthly group recap.

## Security & regression checklist

- A nonmember cannot call group-hub or group discussion RPCs; users removed from a group lose read/post access on the next request.
- Members cannot delete another member's post (except the host) or confirm the month's pick (host only).
- Private notes and libraries are not included in group discussion payloads; authored text is intentionally shared with current group members only.
- Book activity from time-only or percentage sessions never influences pages/hour.
- Date-only preview must not modify anything until the user explicitly approves the proposed changes; verify existing populated dates are unchanged and ambiguous rereads are skipped.
- All event and discussion pages must handle a missing migration gracefully; they should never bypass authorization or write mock data.

## Validation performed in this environment

- TypeScript `tsc --noEmit` passed for app and `tsconfig.test.json` after a **QA-only generated-global fallback** was inserted in `.next/types` because Next.js typegen could not download Linux native bindings. `.next` is **not** included in either delivery ZIP.
- ESLint passed on the modified source and test files.
- Four standalone, real-function smoke tests passed for combined page progress, strict measured speed, fill-only dates, ambiguous rereads and chronology. Added equivalent Vitest regression tests; full Vitest could not execute here because only Windows-native Rolldown bindings were available.
- The actual GroupHub React component was server-rendered with isolated test fixtures and visually checked at 1280px, 390px, 320px; all three viewports had no horizontal overflow and spoiler titles/replies remained concealed. Test fixture data is **not in the application**.
- **Not tested:** applying SQL to a live local Supabase instance, multiplayer workflows against the user's three accounts, actual Next.js build or Playwright browser interactions against a running Next server. The source requires local testing before merging or deployment.

## Suggested development workflow

Copy the patch to a new branch from `develop`, apply migration to local Supabase, run typecheck/lint/test/build locally, test all three accounts, commit, open a PR into `develop`, then test `develop` preview before any main/production PR. Do not merge automatically.
