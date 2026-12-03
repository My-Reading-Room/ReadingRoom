# Community pages, challenges, and yearly bracket — local patch handoff

**Target source:** ReadingRoom-patched (Next.js 16.4.6 / React 19.3 / Supabase), November 23, 2026. This patch does **not** create demo users, fixture records, discussion forums, private books, or automatic awards. It uses your actual existing local group, competition, and yearly-bracket data.

## Visual and functional changes

- **Book Groups (`/groups`):** expanded reading-room introduction, book-spine-themed group hero, group-selection tabs, live member roster with role badges, host-only member controls, invitation-code panel, and explicit empty states. All roster names and counts come from `my_book_groups()`; no synthetic records.
- **Friend Challenges and Group Events (`/friends?view=compare` and `/groups`):** event summary counters, create-event card, live status tags, date progress, per-event standings with comparative score bars and final winner/tie results, invitation and opt-in buttons, and safe admin actions. These use the existing `my_reading_competitions()` RPC; event score privacy has not been broadened.
- **Flexible scheduling:** quick selections for this/last/next week/month, current/next year for group events, or custom inclusive start/end dates. A **single day** is valid; current or past events are allowed. Selected metric calculations use **UTC calendar days**, consistent with the existing scorer.
- **Retrospective events:** creating a past event starts a **48-hour grace period** for acceptance/opt-in and for scoring previously logged activity; this prevents an already-expired event from being impossible to join. Event score cutoff is `greatest(end date + 3 days UTC, created time + 48 hours)`. The cutoff also limits when newly saved/backdated sessions can be counted. Retro scores are descriptive: they are not proof a participant planned the challenge in advance.
- **Favorite Book Bracket (`/reader-tools?view=bracket`):** decorative annual championship header, month-by-month cover cards with real completed-book choices, visually distinct matchups and advancing decisions, three-book or wildcard final, winner presentation, saved selection state and copy action. It retains the original completion-date and bracket calculation logic.
- **Accessibility:** semantic headings, `fieldset` for bracket votes, labeled dates, state badges with text, responsive layout for mobile and desktop, reduced data disclosure.

## Files changed

- `src/app/(app)/groups/page.tsx`
- `src/app/(app)/groups/Competitions.tsx`
- `src/app/(app)/groups/ChallengeCreateForm.tsx` **new**
- `src/app/(app)/groups/actions.ts`
- `src/app/(app)/reader-tools/PersonalViews.tsx`
- `src/app/(app)/reader-tools/page.tsx`
- `src/app/community.css` **new**
- `src/app/layout.tsx` (imports new stylesheet)
- `src/lib/competition-dates.ts` **new**
- `src/lib/__tests__/competition-dates.test.ts` **new**
- `supabase/migrations/20261124000000_flexible_reading_competition_dates.sql` **new**
- `supabase/tests/09_flexible_community_dates.test.sql` **new**
- `docs/IMPORT_AND_METADATA_AUDIT.md` **new**

## Setup — preserve your local test accounts

1. Back up the local/staging Supabase database as you ordinarily would. Do **not** run `supabase db reset` just for this patch: resetting would recreate local database content and may delete your three demo accounts.
2. Apply the **one new additive migration** `supabase/migrations/20261124000000_flexible_reading_competition_dates.sql` to your existing **local development** Supabase database, using the migration workflow already in your repository (e.g. the Supabase CLI's local migration-up command, if configured), not the production database. It replaces **only two community RPC function bodies** while retaining the existing tables and RLS. Do not edit/delete existing migration history.
3. Start the Next.js development app using your established local Supabase configuration. Your existing local accounts, memberships, events and reading sessions should remain in place.
4. Verify: create a one-day challenge including today; a custom challenge in a prior month; an upcoming week; a group event; accept/join each within the cutoff; verify scores/standings, click through multiple real group members; test bracket with a year that has saved completed books; inspect mobile and desktop.
5. If the form shows the new date choices but creation fails with **"Choose an eligible timeframe"**, the **old RPC is still installed** in that local database. Apply the migration to that database and reload.

## Behavior boundaries

- This release improves the **existing** groups/challenges and **personal** annual book bracket; a group forum, shared bracket tournaments, group review feeds, RSVP calendar, badges or permanent trophies still require their own data model/features. It would be misleading to show those as working now.
- No Group/Challenge creation was tested against your real local Supabase. The SQL integration/pgTAP test is provided but requires a running local Supabase service to execute; do not call it production-tested.
- The screenshot/layout check uses a static markup fixture and cannot validate browser/server data loading.
- The source archive contained Windows native packages. Linux-only Vitest/Next native bindings could not be obtained due network restrictions; the app and test suites type-checked with temporary Next route-type declarations and changed app files passed ESLint. Additional direct Node tests checked preset/date validation. Run `npm ci && npm test && npm run typecheck && supabase test db` in your properly configured development environment.
- The percentage-based `estimated_pages` field remains deliberately **excluded** from measured pages, pages/hour speed and page-based competition scoring; timed reading minutes/day/session metrics include percentage sessions.

## Future design backlog suggestions (not implemented)

A richer group *microsite* could add discussion threads, private group reading lists, book-of-month voting, per-month archive and celebration gallery, group-specific annual bracket, member profiles and awards history—each requires explicit authorization and persistence. Presenting them as fake links/cards before the backend exists would make testing confusing. The current patch instead fully styles the real, supported features.
