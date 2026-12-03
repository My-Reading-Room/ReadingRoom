# My Reading Room - Comprehensive Undeployed Release & Deployment Handoff

**Coverage:** November 19 - December 3, 2026  
**Document version:** 1.0, December 3, 2026  
**Intended reader:** Incoming application developer, SQL/Supabase reviewer, security reviewer, and deployment owner  
**Application:** `My-Reading-Room/ReadingRoom` - Next.js 16 / React 19 / TypeScript / Supabase  
**Authority:** This is the consolidated handoff for the proposed NEXT production release. It replaces outdated cumulative status statements in previous rolling Markdown handoffs; original patch release notes and in-repository documentation remain evidence/reference material.  
**Production approval:** **NOT YET APPROVED.** No complete preview/prod security, database, or regression verification has been supplied.  
**Owner confirmation:** The owner reports that the newest Challenges Hub + Insights Refinement patch has been applied to the local Windows application. The owner has not re-uploaded a freshly zipped post-refinement Windows tree for byte-for-byte comparison; reconcile the actual delivered source before release.

> **Critical release distinction:** The owner confirmed that the current PRODUCTION application does **not** include the November 23+ Book Groups and Friend Challenges release. Those and all subsequent changes described as the "pending release candidate" are intended to REPLACE/extend the current production deployment, not merely patch an already-live community release. November 19-22 work is part of the historical evolution and may already be present in production. The actual live Vercel commit and live Supabase migration ledger are **not verified**; do not promote an archived Git SHA to a confirmed deployed SHA.

---

## 0. Read this first: status, risks, and deliverables

### Release in one paragraph

The pending release adds the November 23-24 overhaul of reading-session integrity, Goodreads imports, metadata/editions/series, reviews/private notes, reading methods, reader tools, Book Groups, friend/group competitions, offline logging, and book-club discussion/voting; it then layers December 2-3 Batches 01-09 and post-batch fixes for onboarding, finish/rating/review, timestamp provenance, activity-feed reactions, mutual friendships/private profiles, Insights, security, reading checkpoint fixes, the dedicated Challenges hub, and navigation. The FINAL requested product state also **removes** Read Next, BOTH personal Book-of-Year brackets, customizable Insights widgets, chapter-entry controls, and the release watchlist. Historical data for those retired features is retained; there has been NO destructive cleanup migration.

### Confirmed, implemented, and unverified are different things

| Statement | Status / evidence | Owner/developer action |
| --- | --- | --- |
| Production lacks Book Groups/Friend Challenges | Owner-confirmed at the beginning of the December 2 release work | Retain as a fact until actual production review confirms the current live state |
| Owner locally applied latest refinement patch | Owner-confirmed in this conversation | Obtain actual Windows source ZIP and source/Git status to reconcile files and migrations |
| Batches 01-09 and Challenges/refinement source changes exist | Patch archives, cumulative handoffs, and reconstructed source tree | Review exact source and commit to feature branch; never assume patch history equals merged Git commits |
| All new November/December SQL has been run on local/preview/prod | **Not independently established** | Compare actual migration ledgers per environment |
| Full Next.js build, full Vitest, pgTAP, live 3-account/RLS/browser tests pass on the final tree | **Not established** | Run all; capture CI logs, browser results, and security exceptions |
| Actual active Vercel production commit / Supabase project ref | **Unverified** | Capture current deployment SHA/ID and DB ledger before generating release diff |
| Current release is production-safe | **NOT signed off** | Do not deploy until gates in Sections 12-16 are met |

### Files the incoming developer should receive

1. **The OWNER'S CURRENT, fully patched source-only repository ZIP or branch**, including `src/`, `supabase/migrations/`, `supabase/tests/`, lockfile, `docs/`, CI workflows, and config; exclude `.env*`, credentials, `.git` when submitting a source ZIP, `node_modules`, `.next`, local Supabase volumes, private book/Goodreads exports, logs, and user data. If a Git branch is supplied, review its complete diff and uncommitted files instead.
2. **This handoff** (single authoritative overview), plus the optional original patch archives/manifests and original release notes for provenance. A separate integrated ZIP is not automatically created by combining the individual patches.
3. Test outcomes from the owner's Windows 11 local run: version/commit, `supabase migration list` (redacted as needed), failed/passed manual scenarios, exact errors, and the source ZIP's SHA-256.
4. The confirmed live production deployment SHA/ID and per-environment Supabase migration ledgers. **These are still missing**, not assumed.

### Release-blocking work before the developer opens a production PR

- Reconcile the supplied final source with the **actual** Vercel production code and both databases, not the old source ZIP alone.
- Complete migration rehearsal on a production-like populated **nonproduction** database, including private-note and friendship/security transitions, then run DB tests and direct API authorization tests.
- Verify the Batch 08 page-checkpoint integrity fix under delete/edit/reread/concurrency, and Batch 09 finish-time logic through its SQL migration.
- Verify new friendship-only profile access, reactions/comments, group-private content, and live preview behavior with three separate test accounts.
- Run the entire current app CI/test/build suite. Patch-author checks were focused source/syntax checks, **not** equivalent to a verified release.
- Treat two user-approved items as **known pending improvements, not part of this release**: accurate time for "Started Reading" and permanent cleanup of obsolete feature data (Section 11).

---

## 1. Production baseline and source provenance

### Production versus candidate

- **Expected production branch:** `main`; **expected production hosting:** Vercel; **expected production Supabase project:** `ReadingRoom`. These names come from repository documentation and are not independently verified against live controls.
- **Preview branch:** `develop`; **expected preview Supabase project:** `ReadingRoomDev`. These must be kept separate from real users and production credentials.
- **Archived candidate commit only:** `origin/main` = `c8e305ba7f944a2e5fe179d609e7fa55392ee023` from a November 23 archived Git snapshot. It was associated with the November 22 merge of PR #30, and the archived source lacks Groups/Challenges. **It has NOT been verified as today's active production Vercel SHA.**
- **Archived `origin/develop`:** `59acbd83d1d2ed4d87a6f3bf4d4e4f8439ba170f`; merge base `457fc15b6e383e7f0384ffcb3a9b05125e1db345`. These are historical references for comparing the older development archive, not deployment proof.
- **December 2 original source-only baseline:** `ReadingRoom-source-only(1).zip`, SHA-256 `4d2b4d57d90fdd1adf3c60614277b6d0e62abd83a22dd9acdbac31e6d3e85bc0`. It already contains the November 23/24 integrated changes (not a prod baseline); it does not contain `.git` history. Batches 01-09 build incrementally on this source.
- **Owner's final Windows working tree:** owner reports all most recent refinements installed locally. **Exact byte identity and DB state of the owner's Windows tree have not been verified in this handoff generation.**

### How to establish the actual starting point

In Vercel, open the currently active **Production** deployment, record immutable deployment ID, URL/domain, Git branch, SHA and time, and identify which Supabase project it uses. In the repo, capture `git remote -v`, `git status --short`, `git branch --show-current`, `git rev-parse HEAD`, `git fetch origin --prune`, and the source-vs-live Git diff. Independently inventory **production**, **preview**, and **local** DB migration ledgers. Do not guess that November 20/21 foundational migrations are absent just because they are in a folder. Do not overwrite user changes with `git reset --hard` or force-push.

**Source-comparison warning:** The prior archive-to-archive comparison against archived Nov 22 `main` showed 82 added / 355 modified / 4 removed files, including formatting/generated differences. That was a historical raw-bytes snapshot statistic, **not** the final December 3 candidate-vs-live-production diff and not a reliable count of app features being deployed.

---

## 2. Chronological history: November 19 through December 3

| Date/phase | Source/history evidence | Release interpretation |
| --- | --- | --- |
| **Nov 19** | Next.js library and book detail foundation, editable reading history, chapter-map/OCR work, metadata/series lookup, editions. Previous vanilla-JS/PWA work was being ported. | Historical development context; much of this may already be in `main`/production. |
| **Nov 20** | Log Reading; Insights/reading habits; reading Replay; shelves/friends feed/comparison; Goodreads and catalog tooling; mobile nav/PWA. `20261120000000` and `20261120020000` foundational migrations. | Historical context, potentially already included in production baseline. |
| **Nov 21-22** | Auth/RLS tightening, anon RPC revocation, CI/security jobs, preview environment documentation, Nov 22 merge of PR #30 into archived `main`. | Likely pre-community production ancestry; confirm live SHA. |
| **Nov 23** | Eight new migrations `20261123000000`-`20261123070000`: reading checkpoints/editing, reviewed imports, progress methods, series preferences, reader tools/private notes/reviews, groups/challenges, offline receipts. Implementation was in `ReadingRoom-patched.zip`. | The principal **undeployed** feature foundation. |
| **Nov 23-24, first subpatch** | Community visual refresh, flexible historical/current/future dates for friend/group challenges, `20261124000000` migration; early personal annual bracket visual improvements. | Source improvement later incorporated into November 24 integrated source. |
| **Nov 24, second subpatch** | 2-step Goodreads CSV + missing-dates JSON, estimated page accounting, private Book Group club forums/votes/awards, challenge matchup rooms; `20261124010000` migration. | Source improvement later incorporated into November 24 integrated source. |
| **Nov 24-25** | 35-file cumulative delta from Nov 23 source (15 added, 20 modified), plus integrated Next.js source; local Windows/Docker/Supabase test instructions. | Local candidate, not automatically a Git PR or production release. |
| **Dec 2, original comparison** | User-supplied `ReadingRoom-source-only(1).zip` reconciled to Nov 24 integrated app/SQL. User provided ~30 targeted feature/removal/correctness requirements. | New December work queue established. |
| **Dec 2, B01** | Library newest-first, add-book-in-log, multi-day Log History, TBR start date, partial edit/delete UX. | Source patch; no migration. |
| **Dec 2, B02** | Remove widgets/chapter authoring/release watchlist UI while preserving historical rows; password recovery. | Source patch; no migration. |
| **Dec 2, B03** | Secure book-cover fallback, finish-time provenance/date-only ordering, edit links/session feedback. | Source patch; no migration. |
| **Dec 2, B04** | Combined finish+rating+review, metadata enrichment, welcome/onboarding; finish SQL migration. | Source patch + `20261202000000`. |
| **Dec 2, B05** | Period-bounded Insights/streaks, collapsible sections/scrollable charts, reread simplification, 37 genres, reading-mode chart. | Source patch; no migration. |
| **Dec 2, B06** | Feed likes/emoji/comments, celebrations, monthly/top-eight personal brackets (later retired), Read Next expansion (later retired), nav changes. | Source patch + `20261202010000`. Later final product decisions supersede bracket/Read Next implementation. |
| **Dec 2, B07** | Mutual accepted friendships, private-by-default profiles, new RLS and revocation; friend-sourced Read Next (later retired). | Source patch + `20261202020000`; important live privacy migration. |
| **Dec 2, B08** | Corrective checkpoint/session integrity and atomic reading-history updates. | Source patch + `20261202030000`; still requires live SQL/runtime verification. |
| **Dec 3, original Challenges 404 hotfix** | `/challenges` was missing; first hotfix routed to the existing Compare Friends view. | Superseded by the dedicated Challenges Hub below. |
| **Dec 3, B09** | Derive completion time from session start+duration, show Like UI more clearly, return from Log Add, auto-fill final page, more visible celebrations, stronger manual metadata checks, hide canceled challenges, default Reading Habits open. | Source patch + `20261203000000`. B09's original Library-card donut was later relocated to Insights. |
| **Dec 3, Challenges Hub** | Dedicated `/challenges` index with head-to-head invitations, results, accepted-friend chooser, and links to group challenges. | Source-only hotfix; no migration; replaces redirect-only behavior. |
| **Dec 3, FINAL Insights/feature refinement** | Remove Read Next and both personal book brackets; move book-mode donuts from Library cards to Insights period and lifetime galleries; preserve Library progress bar; add-from-log defaults Currently Reading, add-from-Library defaults TBR. | **Final product state** for the release. No additional SQL migration; stored retired-feature rows remain. |
| **Dec 3, post-refinement owner feedback** | Start Reading event time appears as 12:01; request to consider obsolete database storage cleanup. | Both expressly approved as **DOCUMENTED PENDING IMPROVEMENTS**, not implemented in this candidate. |

**Do not describe the now-removed book brackets or Read Next as launch features just because B06/B07/B09 patch notes described them at the time.** They were built and then retired before the proposed release.

---

## 3. Complete final-state functional inventory

### 3.1 Library, books, shelves, editions, and imports

**Final intended state:**

- Library covers Currently Reading / Want to Read / Finished, manual add, catalog add, searchable cards and table, standardized genres, Goodreads shelf ordering and custom shelf management. Default presentation favors recently added/updated books; retain explicit sorting and filters.
- Books show book/edition metadata, covers, percentage completion or current-page progress for active books, reading history, ratings, private review/journal entries, series details and reread passes. The Library cards' **reading-vs-listening donuts have been removed**; **percentage-complete progress bars remain**.
- Adding a book from **Log Reading** opens manual/catalog add with **Currently Reading** as the default shelf and returns to `/log?book=<id>&date=<original date>` with that book selected. Adding from **My Library** defaults to **Want to Read/TBR** and follows normal Library/book navigation. Users can explicitly override shelf choices. Check both manual and catalog branches.
- Changing TBR -> Currently Reading proposes/sets a real date when appropriate, allows backdating, and does not rewrite imported/historical dates indiscriminately. The book `started_on` remains a **date-only field**; a trustworthy start **time** is not implemented yet (pending item P-01).
- Goodreads **CSV** is the main import foundation (books, ratings, status, shelves, metadata and dates after review). A separate **Recover Missing Reading Dates** path ingests `reading_sessions.json` plus optional `activity.json`, proposing **fill-only** changes to blank `started_on`, `finished_on`, `tbr_added_on`. It avoids changing books, session durations, ratings, notes or manually set dates. Ambiguous rereads and inconsistent chronology are skipped for review. Re-running should be idempotent.
- Goodreads identity reconciliation prioritizes book ID/ISBN/normalized title-author with ambiguity review. Custom shelves and a reviewed change ledger permit staged changes. Genre/edition/series tools remain available separately; imports never silently publish reviews or import private notes.
- Edition changes must preserve old reading sessions' edition/page-count snapshots and historical reread association. Series names/numbers/totals are editable; optional List Of Books provider fills verified missing details only. The catalog's series length is not a promise of future installment count.
- Manual-book **genre** enrichment now completes before navigating away. Verified ISBN is preferred; absent ISBN, a uniquely matching normalized title+author catalog record can fill a **blank** genre. Ambiguous matches do not fill. Manual values are never overwritten by this automatic step. Series fill requires server-only `LOB_API_KEY`, a provider-validated match, and available missing fields. Provider failure never prevents saving; real-world API success is unverified.

**Key source:** `src/app/(app)/library/{page,LibraryView,LibraryTable,BookCard}.tsx`, `library/add/{page,AddBooks,actions}`, `library/import/*`, `library/changes/*`, `library/shelves/*`, `books/[id]/*`, `src/lib/{goodreads-review,goodreads-activity,library-changes,edition-switch,manual-book-enrichment,series-backfill}.ts`, `src/utils/{catalog-server,series-catalog-server}.ts`, migrations `20261123020000`/`040000`.

### 3.2 Reading sessions, progress, rereads, and offline reliability

- Log Reading supports **page range, percent complete, time-only, audio position** and modes **reading**, **audiobook**, **read + listen**. A user may still view/edit historical chapter-derived sessions, but the UI for starting new chapter-method logs and chapter-management controls is retired. Do not delete historical chapter data.
- Logging includes session duration, optional recorded local start time, book and reread pass, private notes, checkpoints, and provenance. The dedicated `/log/history` supports multiple dates/ranges, filters, and Edit/Delete links.
- Percent sessions carry snapshot edition page count/revision and `estimated_pages`, calculated as `(end - start)% * snapshotted page count`, rounded. Estimated page-equivalents can contribute to approximate progress/goals/Insights/`progress_pages` challenge scores; **not** to measured-only pages/hour, and never double-count alongside exact pages. Time-only contributes minutes/activity days, not invented pages.
- Rereads are separate reading passes; do not conflate an original historical date-only pass with a current timed pass. Historical imports do not invent sessions or reading time.
- **Batch 08 integrity contract:** edit/delete/save via owner-authorized transactional RPCs and parent book row locking, maintain `reading_progress_checkpoints`, preserve intentional manual page overrides, rewire successor checkpoints on middle deletions, and save reading-pass reassignment atomically using `save_read_history_atomic`. Authenticated direct DML on checkpoint-sensitive tables is revoked. A user-visible success message/refresh alone is NOT proof that data is correct.
- **Example acceptance:** session A pages 50-100, B 100-150; deleting B should restore book current page 100, with next log default 100 after refresh/relogin. Deleting an old middle session must not blindly rewind a later valid position. Editing a newest session to a valid ending page should atomically update the saved checkpoint. Manually set page 200 must survive deleting an older session.
- Offline Log Reading allows device-side queueing of **new sessions** and syncing when reconnected via idempotent receipt IDs. Conflicts require review instead of overwriting server changes. Authenticated/private pages are not cached by the service worker; signing out may clear pending local unsynced entries.

**Key source:** `src/app/(app)/log/{LogForm,DeleteSessionButton,OfflineReadingQueue,actions,page}.tsx` (actions is `.ts`), `log/history/page.tsx`, `books/[id]/ReadHistoryEditor.tsx`, `src/lib/{session-log,session-page-progress,session-percent-progress,read-history-plan,reading-history,offline-reading-log}.ts`; migrations Nov 23 `000000`/`010000`/`030000`/`070000` and Dec 2 `030000`.

### 3.3 Finish Book, ratings, published reviews, and actual time provenance

- In **Log Reading**, "I finished this book" can end the book while saving the session, optionally set a quarter-star rating and written review, and explicitly choose publication/privacy; the finish/save path uses a transaction RPC. The final page auto-populates to the known page count or 100% on a percent log, with editability. A successful save triggers a celebration when motion settings allow.
- When a valid local **session start time** and **elapsed minutes** are recorded, Batch 09 calculates the finish date/time from those facts; crossing midnight is supported. The server verifies the derived inputs and records `finished_time_source=calculated`. An "I finished" log on today may suggest `now - elapsed duration` as an editable start estimate, but the app must not label unknown historical times as factual. DST-ambiguous cases remain date-only rather than fabricated.
- Changing Book Details status to Finished sets `current_page` to known total when appropriate, triggers a success celebration, and records a date-only completion if it lacks a timed session; it must **not** invent a finish hour.
- Published review content is a separate explicit choice from private drafts/notes. An imported review never auto-publishes. Review publication timestamps are not automatically book-finish timestamps. Unpublishing or unfriending must revoke newly requested read access.
- Feed "finished" events can show reliable derived/recorded times. The **started-reading** event is still generated from date-only `started_on` and may appear around "12:01" in the UI (owner report). Do not present that as an actual start time; see Section 11.

**Key source:** `src/app/(app)/log/{LogForm,actions}`, `src/lib/{finish-book,session-completion-time,friend-feed}.ts`, `books/[id]/{BookEditForm,BookReviewEditor,actions}`, `src/components/Celebration.tsx`; B04 `20261202000000` and B09 `20261203000000` SQL.

### 3.4 Insights, goals, reading methods, recaps, and design

- Insights starts on an appropriate current-period view; periods and actual data scope must agree. Weekly, monthly, and year-based activity/streak/goal calculations respect calendar boundaries, tracking start, and historical goal history rather than mixing lifetime/current-period figures.
- Detailed Insights supports anchored/collapsible sections. **Reading Performance and Reading Habits default OPEN** on a fresh visit. Users can manually collapse them. Dense charts scroll/allow exact-value access rather than clipping categories. Reread comparison panels omit unmeasurable historical comparisons.
- Overall **Reading vs Listening Distribution** remains in Reading Habits. **Immediately after that aggregate pie**, show a per-book donut for **every book with a logged session in the selected reporting period**, respecting period and relevant book/activity filters. Separate modes are Reading, Audiobook, Read + Listen; combined mode counts its minutes once. Untimed sessions show a no-timed-data state, not a false 0/100 split.
- Under **Books & Library** in Detailed Insights, show an **all-time** per-book donut for **every book with logged sessions**, even if none occurred during the selected period. It intentionally ignores the period/activity-mode filter while respecting the selected book filter; the UI must label the scope difference. These donuts are in Insights, **not Library cards**. The Book Details method chart remains.
- Standardized genres were expanded from 26 to 37 without forcibly replacing legacy assigned strings. Keep genres/format distinctions and imported aliases; verify filters/imports and metrics.
- Reading Replay (completed week/month/year) remains with personal activity summaries, streaks, reading-mode measures, achievements based on valid logged facts, and accessible confetti/reveal for qualifying completions. A recap should not imply a period is finalized while it is still in progress. Respect reduced-motion preferences; no animation after failed save and no repeated fake win on refresh.
- Goal features: daily-minute goal and date-effective goal history, weekly minutes/tracked pages and annual books, with start-date/denominator correctness. Approximate pages may qualify for documented progress metrics but never measured reading speed.
- **Both personal book-of-year brackets were REMOVED in the latest refinement**, after earlier B06/B09 implementation. Neither monthly Book of Year nor Top Books of Year is part of this release. Do not add them back in recap, tools, tests, navigation or release notes. Friend/group **challenges** are separate and remain.

**Key source:** `src/app/(app)/insights/{InsightsView,sections,charts,BookModeDonuts,CollapsibleInsightsSection}.tsx`, `src/lib/{insights-period,reading-habits,reading-metrics,book-mode-by-book,reading-replay}.ts`, `src/app/(app)/recaps/ReplayView.tsx`.

### 3.5 Mutual friendships, private profiles, activity feed, and social reviews

- The final relationship model uses **mutual, accepted friendship**, not a one-way Full/Summary profile share. A member generates/redeems a one-use invite that establishes a pending request; the other person must accept. Supported actions include accept, decline, cancel, unfriend, block and unblock. No historical one-way share silently becomes an accepted friend.
- Profiles are **private by default**. A pending requester, stranger, formerly shared Full/Summary viewer, blocked user, and group-only member must not gain access to another reader's private library/profile/session information. Accepted friends see only the explicitly friend-visible scope; **private book notes, unpublished reviews, session notes and auth data remain owner-only even between friends**.
- Relationship state is enforced in Postgres functions/RLS and protected server paths, not only hidden links/buttons. Old `profile_shares` / `profile_share_invites` records and certain legacy functions are retained for migration/history but old grant paths must no longer authorize reads. Friendship revocation must take effect on the next request, including direct PostgREST/RPC attempts and cache refresh.
- Activity feed surfaces authentic start, reading-session, finish, rating/review and relevant friend-visible events; time stamps must reflect actual recorded times or remain date-only. "Started Reading" time is a known gap. Published reviews show only with a deliberate publication state and current authorization.
- Feed interactions added in B06/B07: Like, fixed/custom emoji reactions and first-level comments, own-comment edit/delete, ownership checks, event-key persistence, and a comment-rate limiter (10 new comments/minute). The SQL requires a real event reference and allowed viewer. There is **no** claim of nested reply threads, push notifications or globally public activity.
- Comparison remains distinct from the **Challenges** dashboard. Friend-feed and comparison routes must use accepted friend IDs and database permission checks; client changes cannot grant raw session/notes access.

**Key source:** `src/app/(app)/friends/{page,FeedView,FeedInteractions,ReviewFeed,ComparisonView,interaction-actions}.tsx` (action file is `.ts`), `friends/[id]/page.tsx`, `src/app/(app)/settings/{SettingsForms,actions}`, `src/lib/{friend-feed,friend-comparison}.ts`, `src/data/settings.ts`. Important migrations: `20261202010000_feed_interactions.sql`, `20261202020000_mutual_friendships_private_profiles.sql`.

### 3.6 Private Book Groups and book-club rooms (Nov 23/24 pending release)

- Book Groups are **private**, with group owner/member roles, invitation codes, join/leave/removal and host/owner administration. Existing private two-person reading circles, where present, are separate concepts; do not automatically convert group membership into friendship or vice versa.
- The November 23 group foundation creates `book_groups`, `book_group_members`, and group-linked competitions. Group owners schedule events; eligible members explicitly opt in. Scores are shared within the authorized event context, not as unfiltered private-session dumps.
- November 24 club rooms added **Book of the Month** nominations (up to three nominations per member per month), one changeable vote per member per month, a host-confirmed monthly pick, and members-only discussions. Discussion categories include general, book club, recommendation, spoilers and announcement. Spoiler-masked content and author/host deletion remain supported.
- Private club records include posts, replies, post reactions, nominations, votes and selected picks, read/written through membership-scoped RPCs and RLS. A user removed from the group should lose access on the next request. Do not expose other members' private notes, reviews, complete activity or raw libraries in group discussion payloads.
- The Group Trophy Shelf and group monthly/yearly recaps are **derived from finalized, qualifying group challenge results** (including ties as appropriate). They are **not** a complete group Reading Replay of every member's private logs, nor a full automatic phenotype award engine. No fake winners or data should be injected for empty groups.
- Group nominations are reader-entered titles/authors; they need not be proven catalog editions, and book covers are not guaranteed.

**Key source:** `src/app/(app)/groups/{page,GroupHub,GroupTrophyShelf,Competitions,ChallengeCreateForm,actions,hub-actions}`, `src/app/community.css`, migrations `20261123060000_book_groups_challenges.sql` and `20261124010000_group_club_matchups_progress.sql`.

### 3.7 Friend Challenges, group events, and dedicated Challenges Hub

- 1v1 reading challenges involve accepted friends (post-B07 privacy rules); group challenges require the appropriate membership and opt-in. Readable numeric metrics include **minutes**, **tracked pages** (measured only), **progress pages** (measured + clearly marked estimated), completed books and goal days, plus other supported group duration/habit award metrics. Do not treat audiobook estimated page-equivalents as measured print pages.
- Dates support current, retrospective and future periods, including single-day custom periods up to **366 inclusive days**. Challenge scoring uses UTC calendar dates, Sunday-start weeks, and a source-defined cutoff/grace window for historical eligibility (generally at least 48 hours after newly created retrospective events). This is intentionally not identical to reader-local Insights reporting dates. Never imply a backdated event was created before its actual timestamp.
- A 1v1 invitation must be accepted; group event entry must be opted into. Scores may be provisional until finalized; final history can show win/loss/tie and rematches. Cancels/declines are **hidden from active lists**, but their database rows remain for audit; deletion is not arbitrary hard deletion of completed history.
- **Final navigation:** `/challenges` is a **real hub**, not an alias or 404 redirect to Compare Friends. It displays an accepted-friend chooser, active/pending/finished head-to-head events, create/accept/review actions, and group-challenge links. `/challenges/[id]` is the individual matchup room with score timeline/standings, participant conversation/cheers and context-safe return paths. `/groups` holds group events; `/friends?view=compare` holds comparisons, **not** the landing page for Challenges.
- Dedicated matchup conversations and reactions were added Nov 24; they are distinct from the later B06 activity-feed reactions. Security tests must confirm participants and relevant group members see only allowed messages/metrics.

**Key source:** `src/app/(app)/challenges/{page,[id]/page}.tsx`, `src/app/(app)/groups/{Competitions,ChallengeCreateForm,actions}.tsx`, `src/lib/competition-dates.ts`, migrations `20261123060000`, `20261124000000`, `20261124010000`, `20261202020000`.

### 3.8 Auth, onboarding, cover security, and navigation

- Auth includes login/signup, email-link confirmation and a Batch 02 password-reset request/change flow. Reset links require controlled redirects and a **server-only** `AUTH_RECOVERY_SIGNING_KEY`; test actual email delivery, expiry, replay and generic responses for nonexisting accounts. Do not expose whether a supplied email is registered.
- Optional `/welcome` guided onboarding, accessible from first-run/empty-library/Settings, covers goal setup, Goodreads import guidance, adding/logging a book, privacy and social introductions. It supports skip, resume and restart without wiping the existing library or overwriting unrelated settings.
- Book-cover loading was hardened with an authorized fallback/proxy for approved custom HTTPS sources and catalog failures. Verify real saved cover URLs on Chrome/mobile and after edition changes. Never fix covers by broadly disabling the CSP or exposing private encrypted source values.
- Navigation separates personal and social destinations, maintains standard Library and shelf entry points without duplicate root links, and includes the dedicated `/challenges` route. Removed features should not remain in primary/mobile/Settings nav or clickable empty states. Obsolete bookmarked `?view=next` redirects to Library and `?view=bracket` redirects to Recaps, not into resurrected features.
- Styling preserves the current application design, responsive cards/charts and reduced-motion settings. Tests must include narrow mobile widths, keyboard/accessible labels and browser refresh after mutations.

**Key source:** `src/app/(auth)/`, `src/app/(app)/welcome/*`, `src/components/AppNav.tsx`, `src/components/BookCover.tsx`, `src/app/api/`, `src/utils/security/csp.ts`, `src/proxy.ts`.

---

## 4. Final product removals and retained data (important for deployment)

| Feature | Final app behavior | Back-end/data behavior | Caution |
| --- | --- | --- | --- |
| **Read Next** | Removed page, queue controls, nav links and related recommendation surface. Old `?view=next` redirects to Library. | Existing `reader_tool_entries` records (including `queue`) are **retained**; no destructive migration. | Do not deploy B06/B07 Read Next UI from an older branch over final refinement. |
| **Monthly Book-of-Year bracket** | Removed bracket route/controls/save/delete flows. | Existing `bracket`-kind reader-tool rows retained. | Do **not** confuse this personal bracket with group competitions. |
| **Top Books of Year bracket** | Also removed. | Existing `bracket` rows retained. | Earlier B06/B09 handoff features are superseded. |
| **Configurable My Insights widgets/dashboard** | Removed widget/dashboard customization UI; fixed Insights remains. | Historical dashboard configuration may remain in `reader_tool_entries`. | No automatic DB table drop. |
| **Chapter entry/management** | New chapter-method authoring and UI removed. | Historical chapter-based sessions and any map metadata preserved for read/edit/backward compatibility. | Do not drop older columns or force all old sessions to pages. |
| **Release Watchlist and calendar reminders** | Removed user-facing watchlist/add/edit/reminder UI. | Historical release-watchlist records retained (possibly `release` kind). | Do not drop shared reader-tool table. |
| **Old Summary/Full directional sharing** | Replaced by accepted-friend/private default UX. | Legacy grant rows retained/archived but no longer authorize access after B07; functions/grants updated. | Security migration changes access immediately; do not auto-convert shares. |
| **Library-card reading-method donuts** | Removed; keeps page/% completion progress bar for active books. | Aggregate reading-mode data reused in Insights donuts and Book Details. | Must keep Book Details chart and both new Insights galleries. |
| **Canceled/declined challenges** | Hidden from active challenge lists. | Competition history soft-retained. | Not an API to permanently erase finalized events. |

**Database storage:** No obsolete-feature `DELETE` or `DROP TABLE` operation was introduced by the final refinement. Several retired features share `public.reader_tool_entries` with **still-active** journals, highlights, reading plans, imported history, goals and metadata provenance. Deleting the whole table would cause data loss. The owner explicitly elected to **document** (not implement) cleanup of unused `queue`, `bracket`, `release`, `dashboard` records as a possible future reviewed migration, subject to a backup, dependency inventory, usage measurement and data-retention decision. See Section 11.

---

## 5. Patch lineage and exact application choices

**Do not install a later ZIP as a standalone full source tree.** Most files are incremental deltas with hash-guarded PowerShell apply/verify scripts, `PATCH_FILES/`, `MANIFEST.csv`, and a reviewable Git patch. Their source baselines are exact. Source installers do **not** execute SQL migrations, Git commits, pushes or deployment.

### Initial integrated foundation (November 23/24)

1. `ReadingRoom-patched.zip` (Nov 23 source including Git snapshot and the Nov 23 feature code/migrations). **Never push this archive wholesale**: it contained generated dependencies/Git metadata; work from a clean checked-out repository/source tree instead.
2. Two cumulative Nov 24 development subpatches, merged into `My_Reading_Room_Cumulative_Patch_From_ReadingRoom-patched_20261124.zip` (35 unique changed files). This produced `My_Reading_Room_Full_Updated_Source_From_ReadingRoom-patched_20261124.zip`.
3. The December 2 original source-only snapshot already incorporates the November 23/24 foundation; **do not reapply** those cumulative Nov 24 patches on top of it.

### December incremental series

| Order | Patch archive | Summary | Additional migration? |
| --- | --- | --- | --- |
| 01 | `My_Reading_Room_Dec02_Batch01_Patch.zip` | Recent Library order; add while logging; Log History; start date; edit/delete UI hardening | No |
| 02 | `My_Reading_Room_Dec02_Batch02_Patch.zip` | Retire widgets/chapter-entry/watchlist UI; password recovery | No |
| 03 | `My_Reading_Room_Dec02_Batch03_Patch.zip` | Covers and authentic finish timestamp provenance, session links/feedback | No |
| 04 | `My_Reading_Room_Dec02_Batch04_Patch.zip` | Atomic Finish Book+rating/review; metadata lookup; `/welcome` | `20261202000000` |
| 05 | `My_Reading_Room_Dec02_Batch05_Patch.zip` | Insights periods/streaks/collapsible sections; mode chart; genres | No |
| 06 | `My_Reading_Room_Dec02_Batch06_Patch.zip` | Feed interactions, celebrations, first personal brackets, Read Next, nav | `20261202010000` |
| 07 | `My_Reading_Room_Dec02_Batch07_Patch.zip` | Mutual friendships/private profiles/RLS, challenge access | `20261202020000` |
| 08 | `My_Reading_Room_Dec02_Batch08_Patch.zip` | Atomic reading checkpoint and read-pass integrity | `20261202030000` |
| Post-08 | `My_Reading_Room_Challenges_404_Hotfix.zip` | First `/challenges` landing route (redirect only) | No |
| 09 | `My_Reading_Room_Dec03_Batch09_Patch.zip` | Derived finish time, feed/Log/celebration/metadata fixes; habits default open | `20261203000000` |
| Post-09 | `My_Reading_Room_Challenges_Hub_Fix_Patch.zip` | Replaces redirect-only `/challenges` with real dashboard | No |
| FINAL | Insights/feature refinement patch | Removes Read Next/brackets, repositions donuts, contextual add-book shelves | No |

### FINAL patch has two *alternative* ZIPs - never install both

- **`My_Reading_Room_Challenges_Hub_And_Insights_Refinement_Patch.zip`**: use only when after-B09 source + original `/challenges` redirect hotfix is present but the dedicated Challenges Hub ZIP was **not** installed. This includes both Hub and refinement.
- **`My_Reading_Room_PostHub_Insights_Refinement_Patch.zip`**: use only when after-B09 source + original redirect hotfix + dedicated Challenges Hub ZIP were **already installed**. This contains **only** final refinement.
- The owner's report that the "latest patch" was applied is accepted as the local status, but **which alternative ZIP was used and whether the actual source hashes match are not independently established**. Do not reapply either without reading their `README_FIRST.md` and checking the current tree.
- The final source should have `/challenges/page.tsx` (a dedicated hub), `insights/BookModeDonuts.tsx`, `src/lib/book-mode-by-book.ts`; it should *not* expose the old Read Next or personal bracket screens/actions. Verify after integrating the exact delivered code.

**When reviewing:** Prefer a single clean feature branch diff from verified production/develop to the final integrated source over a long sequence of unreviewed ZIP overlays. Keep historical migration filenames and their order. If an installer reports `CONFLICT`, do not bypass hashes or force-copy patches; compare/rebase the differing files.

---

## 6. Database architecture, migration inventory, and release implications

### 6.1 All top-level Next.js/Supabase migration files in final source

**The following 19 scripts are present in the reconstructed final source tree.** Presence of a script does *not* establish that it has been applied to local, preview or production. Verify the actual ledger separately for each environment; apply only pending migrations in chronological order after confirming the target. The November 18 baseline is a captured existing-production schema; DO NOT blindly rerun it against a populated production database.

| Sequence | Migration filename | Why it matters |
| --- | --- | --- |
| 01 | `20261118000000_baseline_production_schema.sql` | Baseline captured from Nov 18 live database; reconcile ledger, not blind reapply |
| 02 | `20261120000000_user_books_updated_at.sql` | Updated-at/version provenance trigger for books |
| 03 | `20261120020000_goal_history_local_date.sql` | Goal history/effective local-date data and RLS |
| 04 | `20261121000000_revoke_anon_access.sql` | Anonymous/public RPC grants reduced |
| 05 | `20261123000000_reading_progress_checkpoints.sql` | Page checkpoint provenance, transactional session save/delete |
| 06 | `20261123010000_edit_reading_sessions.sql` | Editable sessions and owner-only session notes |
| 07 | `20261123020000_reviewed_library_updates.sql` | Goodreads identity, shelves, change proposal ledger, historic editions |
| 08 | `20261123030000_session_progress_methods.sql` | Time-only/percent methods, edition snapshot, generated estimated pages |
| 09 | `20261123040000_series_preferences.sql` | Series lifecycle preferences and migration/merge tools |
| 10 | `20261123050000_reader_tools.sql` | Reader-tool records, private book note migration, reviews, sharing |
| 11 | `20261123060000_book_groups_challenges.sql` | Private groups, memberships, 1v1/group challenges, scoring and block rules |
| 12 | `20261123070000_offline_session_receipts.sql` | Offline idempotency/receipt sync RPC |
| 13 | `20261124000000_flexible_reading_competition_dates.sql` | Current, retrospective, future custom challenge periods and cutoffs |
| 14 | `20261124010000_group_club_matchups_progress.sql` | Club posts/replies/votes/picks, challenge conversations, approximate-page metric |
| 15 | `20261202000000_finish_reading_session.sql` | Atomic Finish Book + session + rating/review path |
| 16 | `20261202010000_feed_interactions.sql` | Feed reactions/comments, event permissions and throttling |
| 17 | `20261202020000_mutual_friendships_private_profiles.sql` | Accepted-only friendship authorization; retire Full/Summary access |
| 18 | `20261202030000_session_progress_integrity.sql` | Lock/checkpoint integrity, read-pass atomic updates, revoke direct session DML |
| 19 | `20261203000000_session_derived_finish_time.sql` | Server-validated completion timestamp derived from start+duration |

The last **five** scripts (15-19) were introduced during December patches (B04/B06/B07/B08/B09). The FINAL Insights/removal refinement and Challenges Hub add **no** new SQL migration. Do not invent a cleanup migration or a Started Reading time column: neither is part of the release.

### 6.2 Significant data models and RPC surfaces

| Domain | Principal data / functions to inspect |
| --- | --- |
| Reading/book progress | `user_books`, `reading_sessions`, `reading_progress_checkpoints`, `reading_session_private_notes`; `save_reading_session`, `edit_reading_session`, `delete_reading_session`, `save_read_history_atomic` |
| Finish flow | Review final `finish_reading_session` RPC contract and its B09 replacement, finished time/source fields in read-pass metadata, `book_reviews` |
| Reviewed library/imports | `personal_shelves`, `personal_shelf_books`, `library_change_items`, `reading_session_editions`; `apply_library_change` |
| Percent progress | `reading_sessions.progress_start_percent`, `progress_end_percent`, `progress_edition_revision`, `progress_edition_page_count`, generated `estimated_pages`; `user_books.progress_edition_revision` |
| Personal tools/private content | `reader_tool_entries`, `book_private_notes`, `book_reviews`, `reading_goal_history`; private journal/highlights versus explicitly published reviews |
| Legacy shares | `profile_shares`, `profile_share_invites` retained but disabled as an authorization path after B07; related legacy RPC grants |
| Mutual friends | `friendships` and `my_friendships`, request/redeem/accept/revoke/block RPCs; check `can_view_profile`/`can_view_full` replacement definitions |
| Feed interactions | `feed_reactions`, `feed_comments`, `can_interact_feed_event`, owner/comment-edit and rate-limit policies |
| Groups | `book_groups`, `book_group_members`, `book_group_action`, `my_book_groups` |
| Challenges | `reading_competitions`, `reading_competition_entries`, `reader_challenge_blocks`, `reading_competition_action`, `my_reading_competitions` and scoreboard/finalization routines |
| Club | `book_group_posts`, `book_group_replies`, `book_group_post_reactions`, `book_group_nominations`, `book_group_votes`, `book_group_picks`; `book_group_hub_action`, `my_book_group_hub` |
| Challenge room | `reader_challenge_messages`, `my_competition_conversation`, `competition_conversation_action`, `my_competition_timeline` |
| Offline | `offline_session_receipts`, `sync_reading_session` |

**Source-of-truth caution:** Actual live function signatures/RLS should be read from Postgres catalogs or `pg_get_functiondef` after migration, then compared with the checked-in SQL and generated types. This table lists interfaces, not a guarantee of live availability.

### 6.3 Migration hazards that need explicit review

1. **Baseline reconciliation:** A recorded `20261118000000` production baseline is not a migration to blindly replay on production. Determine already-applied migration versions and objects, and resolve any drift before applying new SQL.
2. **Private note split (Nov 23 `050000`):** `user_books.notes` moves to owner-only `book_private_notes` and legacy writes are redirected. Older application binaries may no longer read notes correctly. Do not roll back code without migration-aware compatibility planning.
3. **Percentage snapshot (Nov 23 `030000`):** `estimated_pages` is generated from percent and edition-specific snapshot values, not a client writable field. Historical sessions keep their original edition revision; prohibit double-counting.
4. **Challenge scoring (Nov 24):** Function bodies and cutoff windows change. UI and SQL migration versions must match or new date forms/metrics can fail. Watch UTC date boundaries and backdated logs.
5. **B04 finish transaction:** Ensure private review visibility defaults, atomic save, replay-safe duplicate handling, and cross-user authorization. Not every status update has a trusted time.
6. **B06 -> B07 sharing policy transition:** B06 initially restricted emoji/comments via reciprocal Full shares. B07 replaces that boundary with accepted friendship; earlier Full/Summary grants must not remain functional. Test RLS on **direct API calls**, not just React affordances.
7. **B07 friendship migration:** It intentionally revokes legacy share visibility without auto-mutual acceptance; this is a privacy change users may perceive as loss of access. Preserve historical rows, inform affected users, and keep group membership independent.
8. **B08 DML revocations:** A direct browser/integration write to `reading_sessions`, `reading_progress_checkpoints`, or `reading_session_private_notes` will be rejected. Audit all entrypoints/offline sync for use of owner-checked RPCs. Recheck `SECURITY DEFINER` search paths, grants, row locks, stale versions and race behavior.
9. **B09 completion time:** Validate local wall-clock arithmetic, midnight rollover, actual event provenance, date-only fallbacks and DST transitions. Imported start/finish dates are not arbitrary clock values. Do not claim historical time completeness.
10. **Retired features:** Do not drop `reader_tool_entries` or history tables to save Supabase storage. There is no approved destructive cleanup. Maintain backup/retention and backward compatibility.

### 6.4 Database rehearsal on nonproduction only

- Back up the owner's local data before changing it. On a **separate disposable test database**, run baseline-to-final migration tests from scratch. On a **populated copy** approximating actual production schema, practice only the pending migrations; inspect the *ledger*, object definitions, grants, FK dependencies and applied SQL status. The repository's `supabase/seed.sql` contains development-only fixtures.
- Verify source and target DB project explicitly. `supabase start` uses local Docker, but a CLI workspace can also be linked to remote projects; do not run `db push` or a remote migration just because a branch is checked out. Use `supabase migration list`, local DB lint/pgTAP, and a read-only comparison of project metadata before any mutating command.
- The owner has **three existing local test accounts**. Preserve them; never use `supabase db reset` on their populated local instance simply to bring migration files up to date. Reset is permitted only on a deliberately disposable database and after verifying the target.
- In preview, apply the exact reviewed migration chain to the **nonproduction** `ReadingRoomDev` project, with a backup and deployment checklist. **Do not** connect an unreviewed preview frontend to production DB or expose production secrets in a PR.
- For production, arrange backup and a tested restore/forward-fix strategy. Code rollback after privacy/notes schema changes may be unsafe without a compatibility shim. A destructive DB rollback could discard post-release books, reviews, competitions and conversations.

---

## 7. December 2 requirement-to-final-state matrix (30 items)

**Legend:** `SOURCE` = implemented in proposed source, **not** certified by integrated tests. `RETIRED` = initially built or available, then deliberately removed in the final refinement. `SOURCE / QA` = source correction included but its prior regression requires live testing. `PENDING` = not included. This is an engineer's acceptance matrix, not a claim about the deployed application.

| ID | Requested change | Final disposition and code path/validation note |
| --- | --- | --- |
| D2-01 | Accurate Finished Reading time | **SOURCE B03/B09** - from logged local start+duration, save provenance; date-only when unknown, DST test |
| D2-02 | Activity feed likes/emoji/comments | **SOURCE B06/B07/B09** - persisted comments/reactions, accepted friendship RLS; actual two-user/API test pending |
| D2-03 | Add Book from Log | **SOURCE B01/B09/final refinement** - return to selected Log book/date; default Currently Reading; library default TBR |
| D2-04 | Finish Book with rating/review | **SOURCE B04/B09** - atomic finish, optional quarter stars, review privacy, automatic last-page/100% |
| D2-05 | Confetti/animations | **SOURCE B06/B09** - completion, Book Details status, final eligible recap; reduced-motion check pending |
| D2-06 | Month-choice Book-of-Year bracket | **RETIRED after B06** - deliberately removed entirely from final UI/actions |
| D2-07 | Top Books of Year bracket | **RETIRED after B06** - deliberately removed entirely from final UI/actions |
| D2-08 | Book-level reading-type pie | **SOURCE B05/B09/final refinement** - Book Details chart plus period and lifetime Insights galleries, not Library card |
| D2-09 | Remove custom Insights widgets | **SOURCE B02** - customization UI retired, normal fixed Insights kept, data retained |
| D2-10 | Remove chapter creation/management | **SOURCE B02** - user-facing authoring retired; historical sessions retained |
| D2-11 | Remove release watchlist/reminders | **SOURCE B02** - user-facing controls retired; saved data retained |
| D2-12 | Mutual friend requests | **SOURCE B07** - request/accept/decline/cancel/unfriend/block; consent and negative API tests pending |
| D2-13 | Default private accepted-friend sharing | **SOURCE B07** - RLS/privacy, old Summary/Full no longer grant access; 3-account penetration tests pending |
| D2-14 | First-run tutorial | **SOURCE B04** - `/welcome` and Settings revisit, skip/resume/goals/import/privacy |
| D2-15 | More genres | **SOURCE B05** - standardized choices 26->37; preserve old tags |
| D2-16 | Collapsible Insights | **SOURCE B05/B09** - Reading Performance and Habits default open |
| D2-17 | Compact reread comparisons | **SOURCE B05** - do not fabricate comparisons for date-only past reads |
| D2-18 | Fix broken covers | **SOURCE B03 / QA** - protected proxy/fallback; confirm real HTTPS URLs and CSP in local/preview |
| D2-19 | Dense charts/readable values | **SOURCE B05** - scrollable accessible charts/tables; narrow mobile checks pending |
| D2-20 | Comprehensive Log History | **SOURCE B01** - `/log/history` filtered date ranges and edit/delete controls |
| D2-21 | Delete session resets checkpoint | **SOURCE B08 / QA** - atomic checkpoint and page rewind; live concurrency/pgTAP gate open |
| D2-22 | Reliable Edit Session | **SOURCE B01/B03/B08 / QA** - direct entry points, atomic edit, read-pass provenance; live check pending |
| D2-23 | Manual genre/series enrichment | **SOURCE B04/B09 / QA** - verified ISBN or unambiguous exact title-author genre; series with `LOB_API_KEY` |
| D2-24 | Newest-first Library | **SOURCE B01** - default recent ordering; regression tests required |
| D2-25 | TBR -> Reading start date | **SOURCE B01** - date prompt/default when explicit; **time remains PENDING** |
| D2-26 | Read Next expansion | **RETIRED** - all Read Next UI/action surfaces removed in final refinement; old data retained |
| D2-27 | Forgot/reset password | **SOURCE B02** - protected server secret, email/redirect/expiry checks pending |
| D2-28 | Personal/Social navigation | **SOURCE B06 + Challenges Hub** - separate groups and dedicated `/challenges` |
| D2-29 | Correct week/month/year semantics | **SOURCE B05** - period-bounded habits and goal history; compare boundary dates |
| D2-30 | Redundant Library nav | **SOURCE B06/final refinement** - simplified primary nav; Library remains home |

**Later explicitly confirmed deviations:**

- "Started Reading" precise time was **not** solved by D2-25 or D2-01 (those address start *date* and finish *time*, respectively). Record it under Pending P-01.
- Read Next, personal monthly bracket and personal top-books bracket are **retired**, even though earlier source patch tests/documents covered them.
- Reading-mode donuts now belong to **two detailed Insights galleries**, not Library cards. Reading Habits defaults **open**.
- Cancelled/declined challenges are filtered from active lists, **not physically removed** from storage.
- No obsolete data purge is included. Record under Pending P-02.

---

## 8. Latest route, module and test ownership map

| Concern | Primary current locations (relative to repository root) |
| --- | --- |
| App root, nav, CSS | `src/app/(app)/page.tsx`, `src/app/(app)/layout.tsx`, `src/components/AppNav.tsx`, `src/app/components.css`, `src/app/community.css` |
| Library/list/cards | `src/app/(app)/library/{page,LibraryView,LibraryTable,BookCard}.tsx`, `src/data/library.ts` |
| Add book and contextual defaults | `src/app/(app)/library/add/{page,AddBooks,actions}`, `src/lib/manual-book-enrichment.ts` |
| Goodreads CSV, JSON, proposal review | `src/app/(app)/library/import/*`, `src/app/(app)/library/changes/*`, `src/lib/{goodreads-review,goodreads-activity,goodreads-import}.ts` |
| Shelves | `src/app/(app)/library/shelves/*`, `src/lib/library-view.ts` |
| Book details, edition, series, review, reread history | `src/app/(app)/books/[id]/*`, `src/lib/{edition-switch,read-history-plan,reading-history,series-preferences}.ts` |
| Log/History and progress | `src/app/(app)/log/*`, `src/app/(app)/log/history/page.tsx`, `src/lib/{session-log,session-page-progress,session-percent-progress}.ts` |
| Finish time, feed events | `src/lib/{finish-book,session-completion-time,friend-feed}.ts`, `src/app/(app)/log/actions.ts` |
| Goal metrics, mode charts, replay | `src/app/(app)/insights/{InsightsView,sections,BookModeDonuts,charts}.tsx`, `src/lib/{book-mode-by-book,insights-period,reading-metrics,reading-habits,reading-replay}.ts`, `src/app/(app)/recaps/*` |
| Friend requests/feed/reviews/comparisons | `src/app/(app)/friends/*`, `src/app/(app)/settings/{SettingsForms,actions}`, `src/data/settings.ts` |
| Challenges dedicated hub / matchup | `src/app/(app)/challenges/page.tsx`, `src/app/(app)/challenges/[id]/page.tsx`, `src/app/(app)/groups/Competitions.tsx` |
| Book Groups and club | `src/app/(app)/groups/{page,GroupHub,GroupTrophyShelf,ChallengeCreateForm,hub-actions,actions}` |
| Onboarding/recovery/auth | `src/app/(app)/welcome/*`, `src/app/(auth)/*`, `src/app/auth/confirm/*`, `src/proxy.ts` |
| Cover/security and catalog | `src/components/BookCover.tsx`, `src/app/api/*`, `src/utils/{catalog-server,series-catalog-server}.ts`, `src/utils/security/csp.ts` |
| DB types/schema and SQL tests | `src/types/database.ts`, `supabase/migrations/*.sql`, `supabase/tests/*.sql` |
| CI and secrets | `.github/workflows/ci.yml`, `.gitleaks.toml`, `SECURITY.md`, `.nvmrc`, `package.json`, `package-lock.json` |

**Note on paths:** File names in older handoffs sometimes refer to now-deleted modules (e.g., bracket helpers and dashboard widgets) or retired components still retained only for backward compatibility. Inspect the **final submitted source**, not an archived B06 checkout. A file's existence does not mean the UI still exposes it. Files named `actions.ts` are Server Actions; the curly-braced shorthand above is descriptive, not a literal filesystem path.

### In-repository documentation that remains useful but may be dated

- `README.md`: environment separation, baseline DB/CI/branch contract (some screenshots or descriptions predate final privacy/removals).
- `SECURITY.md`: vulnerability handling; privacy/security expectations.
- `docs/READING_ROOM_FEATURES.md`: November 23 feature rollout, including later **retired** widgets/watchlist/Read Next/bracket; do **not** use it as a final feature list.
- `docs/SESSION_AND_SERIES_MIGRATIONS.md`: edition/percent/series migration semantics.
- `docs/COMMUNITY_REFRESH_HANDOFF.md`: November 23-24 flexible dates and initial community UI; bracket details superseded.
- `docs/LOCAL_IMPLEMENTATION_HANDOFF_2026-11-24.md`: Goodreads two-stage import, group-club and meetup details.
- `docs/SERIES_CATALOG_SETUP.md`: optional List Of Books API setup/quotas.
- `docs/IMPORT_AND_METADATA_AUDIT.md`: earlier metadata/import inventory; verify against later source changes.
- `legacy/`: former vanilla-JS app and historical SQL; it is **not** the current Next.js deployment target and its migrations must not be run as additional top-level migrations.

---

## 9. Runtime environments, keys, and local developer setup

### Technology and deployments

- **App stack:** Next.js `16.4.6`, React `19.3.0`, TypeScript, Node >=22, Supabase SSR/browser/server clients. App package version `3.0.0-alpha.0` in reviewed source.
- **Local:** Windows 11, PowerShell, Docker Desktop, local Supabase CLI/Postgres/Auth and `npm run dev` at `http://localhost:3000`. The owner's local 3-user data is non-disposable.
- **Preview:** Vercel development/PR environment using a **separate** hosted `ReadingRoomDev` Supabase project per repository README. Verify these exact project connections before mutating schema.
- **Production:** `main` -> Vercel; hosted `ReadingRoom` Supabase per README. Confirm actual project refs/secrets, Git SHA and associated deployment ID.

### Runtime configuration / secrets review

| Key | Role / security rule |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Public URL of the **correct** target project; do not point local tests to prod |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public/publishable browser key, not service-role secret |
| `NEXT_PUBLIC_SITE_URL` | Trusted app origin for redirects/recovery links |
| `AUTH_RECOVERY_SIGNING_KEY` | **Server-only** secret needed for password recovery; provision separately per environment |
| `GOOGLE_BOOKS_API_KEY` | Optional server-side catalog metadata provider; monitor real quotas/results |
| `LOB_API_KEY` | Optional server-only List Of Books series provider; **necessary for automated verified series fill** |
| `OPEN_LIBRARY_CONTACT` | Optional provider contact/attribution configuration |
| `CSP_REPORT_ONLY` | Controlled investigation of Content Security Policy; do not weaken CSP broadly for cover fixes |

Do not include `.env.local`, auth tokens, service-role keys, linked project secrets, personal Goodreads archives, or live user data in source ZIPs/PRs. Server routes validate requests and rate-limit catalog access; `src/proxy.ts` enforces session refresh and nonce-based CSP. Use owner-bound RLS and `requireUser()` rather than trusting client identity claims.

### Safe local checks (PowerShell)

```powershell
cd C:\path\to\ReadingRoom
node --version
supabase status
supabase migration list
npm run dev
```

Use your existing local `.env.local` pointed at `http://127.0.0.1:54321` and the local Supabase publishable key shown in `supabase status`. `npm run dev` is the cross-platform script; the repository's historical `dev:local` script uses POSIX-style inline environment assignments and should not be assumed directly compatible with Windows PowerShell. Never silently overwrite the owner's known-working local config.

For the incoming developer's **fresh disposable environment**, `npm ci` and a separate disposable local DB are appropriate. For the owner's populated local instance, do not run `supabase db reset` to apply pending migrations; that would recreate the DB and lose test data. When working with the Supabase CLI, always check the command's target and `--help` before using potentially remote flags.

---

## 10. Verification evidence versus required release tests

### 10.1 What earlier patch builders actually verified

- The Nov 23-24 foundation and Dec 01-09 source batches had various targeted code-source assertions, syntax parsing/transpilation, hash manifests, Git patch-apply tests and a few isolated component renders. These were **not** a full integrated CI pass against the owner's Windows app.
- B06 reported 6 focused pure-data checks; B07 20 focused checks; B08 25 focused checks plus 35 SQL assertions added to a pgTAP test file; B09 9 focused checks; final Insights refinement 10 focused grouping checks and a TypeScript parser scan. **Do not add these counts together and call them total tests passed**: methods/scopes overlap and several are not the actual Vitest/SQL runner.
- The source of `supabase/tests/10_session_progress_integrity.test.sql` has 35 planned assertions, but that is **not** evidence they ran. The B09 `11_session_derived_finish_time.test.sql` similarly requires execution against Postgres.
- The latest refinements' Git patch applicability and source checks were verified against reconstructed frozen baselines, not against the exact owner-local checkout. Multiple patch archives and handoffs exist; the owner has reportedly applied the latest variant, but there is no observed end-to-end pass yet.
- **Unknown:** whether any of the actual Nov 23/24 or Dec 2/3 SQL migrations were applied by the owner locally; whether the owner's three test users completed all acceptance tests; which local Git branch contains the change. Obtain evidence.

### 10.2 Run these automated checks on the EXACT final candidate

```powershell
npm ci
npm run format:check
npm run lint
npm run typecheck
npm test
npm run test:legacy
npm run build
supabase db lint --fail-on error
supabase test db
```

Run the DB tests against a deliberately selected **disposable local** instance or properly backed-up dedicated staging schema, after installing the complete migration chain. The GitHub CI workflow also runs full migration startup/seed, secret scanning (gitleaks), production-dependency audit and CodeQL when configured. Capture actual console logs, exact commit, runtime version, failing file/line and database errors; do not replace failing results with previous patch-author smoke-test summaries.

### 10.3 Required manual acceptance with three isolated test accounts

Create separate browser profiles/sessions for **A**, **B**, **C** to prevent cookie cross-contamination. Use only test data and test Supabase, not real production books. Record PASS/FAIL, dates, screenshots or error logs, and source SHA for each major scenario.

| Area | Scenario / invariant | Release gate |
| --- | --- | --- |
| Existing data | Verify all three accounts retain books, ratings, imported dates, notes, journals, sessions and private reviews after additive migration | **Blocker** |
| CSV import | Small Goodreads CSV -> preview -> apply -> same CSV again; correct IDs/shelves/dates, no duplicates/unpublished review leak | High |
| JSON historical recovery | Supply `reading_sessions.json` and optional `activity.json`; fill only absent start/finish/TBR dates, skip ambiguous rereads, no sessions/time invented, rerun no-op | High |
| Add from Log | Add manual then catalog book from Log; default Currently Reading and return to preselected book/date; Library add defaults TBR, both allow override | High |
| Session checkpoint | Save 50-100 then 100-150; delete latest -> current=100 and next log=100 after refresh/relogin; delete middle/old across rereads without false rollback | **Blocker** |
| Session editor | Edit most recent/old log, change page/end/time, reassign read pass; stale/conflicting concurrent update rejected; correct notes/provenance | **Blocker** |
| Direct DB writes | Authenticated raw PostgREST INSERT/UPDATE/DELETE to checkpoint-sensitive tables must fail; authorized RPCs work, service/owner controls scoped correctly | **Blocker** |
| Reading methods | Pages/percent/time-only/audio/read+listen: correct minutes, estimated vs tracked page labels, never percent/time-only reading speed; edition switch history snapshot | High |
| Finish action | From session: last page/100% auto-fill, exact derived end time, atomic status+rating+review, private by default; double submit/rollback; from Book Details finish time remains date-only if unknown | **Blocker** |
| Started events | Confirm activity feed does not claim date-only start is an actual timestamp; the reported 12:01 bug remains documented pending | Known issue |
| Feed sharing | A-B pending: no mutual access; accept -> authorized feed/reactions; C stranger/group-only cannot see private info; unfriend/block immediate denial in UI and **raw RPC/PostgREST** | **Blocker** |
| Legacy sharing | Old Full/Summary grants (even reciprocal) no longer authorize data; no auto friendship; private notes/drafts protected from accepted friends | **Blocker** |
| Feed interactions | Like, Unicode/custom emoji, comment/edit/delete own, unlike, rate-limit, revoked/removed event, published vs unpublished review, owner vs foreign comment | **Blocker** |
| Book Groups | Invite/join/owner/transfer/remove; host permissions, 3 nominations/member/month, one vote/member, vote changes/pick, nonmember denied forum and spoiler content | **Blocker** |
| Group awards | Finalized qualifying events only, tie/no-winner logic, monthly/yearly competition highlights, no fake reading data | High |
| Challenges | Dedicated `/challenges` page works (NOT a redirect); create/accept/decline/score/rematch; `/challenges/[id]` discussion/cheers; canceled/declined hidden; group challenges intact | **Blocker** |
| Competition dates | Past/current/future one-day/custom/366-day windows, score cutoff after deadline, UTC Sunday week and estimated-vs-tracked metrics; no retroactive false chronology | High |
| Insights | Week/month/year boundaries, historical goal history, start-date denominator; Reading Performance/Habits default open, accurate data filters | High |
| Per-book donuts | Reading Habits overall pie followed by each book in selected time period; Books & Library lifetime gallery includes old books; combined mode counted once; untimed state explicit | High |
| Library cards | No method donuts; active books retain real page/% completion progress bar | High |
| Recaps | Completed periods only, authentic stats, confetti on successful book finishing/recap; reduced-motion accessibility | High |
| Removed features | No Read Next page/nav, no monthly/top-books brackets, no widget customization, no new chapter UI, no watchlist; old links redirect safely; data unaffected | High |
| Catalog/series | ISBN exact or unambiguous title-author genre, no overwrite, provider failure still saves, `LOB_API_KEY` series only when available/validated | High |
| Covers | Catalog/custom/saved/encrypted cover URLs load or fail safely with fallback under strict CSP; mobile/scroll caching | High |
| Auth/onboarding | New-account welcome, skip/restart, saved goals, privacy explanation; password request email, expired/replayed link and redirect protections | High |
| Offline | Queue offline logs, reconnect/sync once, conflicting updates require review, logout warns/clears unsent queue per policy, no private PWA cache | High |
| Accessibility | Mobile 320/390px and desktop; keyboard, charts, long lists, screen readers, CSP and reduced-motion behavior | High |

### 10.4 Security-specific negative test matrix

- **Unauthenticated**: no private content, community RPCs, review drafts, session notes or unrestricted function execute; verify `anon` grants and SECURITY DEFINER search paths.
- **Account A**: owns records, can access own private notes and unpublished reviews, can edit/delete own sessions through RPC only.
- **Account B accepted friend**: friend-visible aggregates/posts/books allowed per design; owner's notes/drafts/session secrets **denied**. Removal immediately denies subsequent read/write requests. Existing group membership should not bypass this.
- **Account C pending / stranger / prior Full share / blocked / group-only**: read/query/POST against friend profiles, feeds, comment/reaction tables, private reviews and book details **denied** even when guessing IDs/old tokens.
- **Group nonmember/revoked member**: private nominations, discussions, posts and participant data denied after removal; host-only destructive/selection actions denied to members.
- **Challenge outside participant/group scope**: room messages, scoreboard details and eligible participant fields denied; no unauthorized competitive score changes or late backdated-log scoring.
- **Abuse/races**: invite code replay/expiration, self-accept, duplicate challenge/invite, rate limits, editing stale sessions, reading-pass migration atomicity, cross-account data cache, CSP/proxy SSRF constraints on cover URLs.

**No cross-user privacy assurance is complete without direct database/API tests.** Hiding React controls is not authorization.

---

## 11. Known pending improvements, nonrelease scope, and unresolved QA risks

### P-01. "Started Reading" lacks a trustworthy time (OWNER CHOSE: DOCUMENT, DO NOT IMPLEMENT NOW)

**Observed:** The owner sees a "Started Reading" event with a time around **12:01**, suggesting a UI fallback. In the examined source, the activity feed's start event is constructed from `read_history[*].started_on` (date only); `reading_sessions.start_local_time` is a different fact. The stored start **date** should not be represented as a real 12:01 AM reading start. We have not independently reproduced the exact UI fallback path.

**Desired future solution:**

1. When explicitly changing TBR -> Currently Reading, persist a genuine date and time **only if a trustworthy present-time event exists**; keep manual/historical dates date-only unless the user supplies a real time.
2. When starting by saving the first reading session on the same reading pass/day, prefer its actual recorded local start time if authoritative and appropriate.
3. Maintain read-pass/reread-specific provenance; do not backfill original-pass start times from current reread logs.
4. Display date-only starts without a fabricated hour; define safe ordering among date-only and timed events, including timezone/DST behavior.
5. Test feed sorting around midnight, retrospective imports, timezone changes, rereads and concurrency.

**Implementation status:** **NOT INCLUDED** in any current pending-release migration, including B09. Do not silently add a new time column to this release or claim that B09 finish-time calculation solves starts. Track as a separate issue/PR after review.

### P-02. Permanent deletion of retired-feature records (OWNER CHOSE: DOCUMENT, DO NOT IMPLEMENT NOW)

**Observed:** Read Next, personal book brackets, release watchlist and configurable dashboard widgets were removed from user-facing code. Their **existing DB records remain** in `public.reader_tool_entries` (common kinds include `queue`, `bracket`, `release`, `dashboard`). The shared table is also used for **still-active** reading journals/plans, historical Goodreads/reader metadata and other reader tools. No deletion of those rows or drop of the shared table is included.

**Desired future solution:** audit actual record counts/sizes and FK/dependency references per kind, make a retention/export/back-up decision, and only then write a reviewed **targeted** cleanup migration and pgTAP tests. Do **not** delete `reader_tool_entries` itself, or drop history before confirming archive/rollback requirements. If reclaiming PostgreSQL disk, distinguish logical deleted-row space from physical allocation; no guaranteed immediate free-tier usage decrease.

**Implementation status:** **NOT INCLUDED**. This is not a release blocker unless current measured hosted storage indicates a separate urgent quota issue. The owner's locally hosted Docker DB usage does not itself equal hosted Supabase quota usage.

### Other open verification risks, not necessarily new feature requests

| Severity | Risk | What closes it |
| --- | --- | --- |
| **Release blocker** | Exact live production app SHA and DB migration ledger unknown | Immutable Vercel and Supabase evidence; final diff against actual live state |
| **Release blocker** | B07 friendship/privacy migration RLS not proven in full live three-account testing | Raw REST/RPC negative tests, grants review, valid/blocked/revoked state tests |
| **Release blocker** | B08 checkpoint logic only source-checked, not verified against populated real DB | SQL/pgTAP + concurrency/edit/delete/reload tests and clean app CI |
| **Release blocker** | Full integrated Next/Vitest/build/DB test and preview acceptance not recorded | CI green for exact release SHA + signed browser/staging evidence |
| High | B04/B09 finish transaction and DST/timestamp provenance may have edge bugs | Boundary tests, double-submit/rollback and SQL function review |
| High | Actual external metadata enrichment not verified with representative providers | Configured quota-safe ISBN/title-author/series samples and no-overwrite assertions |
| High | Existing private data, migration ledger and compatibility may drift from code | Populated DB rehearsal, note migration review, full account export/restore proof |
| High | Canceled challenges remain stored while UI hides them | Explicit audit/retrieval policy; ensure active state filters and stale direct links behave correctly |
| Medium | Cover proxy/CSP/custom HTTPS URLs and image-cache behavior | Browser and real-safe-URL validation, no CSP weakening |
| Medium | Confetti, onboarding, donut displays and responsive navigation | Real browser/assistive-tech/reduced-motion tests |
| Medium | Old docs contain pre-removal descriptions of Read Next and brackets | Treat this file as current and update end-user docs/release notes before deploy |
| Medium | Offline queue may reference direct session mutations prohibited by B08 | Audit client/server sync paths and SQL privilege changes |
| Future only | Public group discovery, true real-time notifications/chat, comprehensive group Replay/phenotype awards, public leaderboards | Separate approved design/privacy scope, not implicit in this release |

---

## 12. Incoming developer's GitHub/Vercel/Supabase deployment playbook

**Global rule:** The owner wants the **incoming developer** to review/test/deploy. Nothing in this document grants permission to run hosted SQL, merge a PR, move production secrets, or modify real user data without normal project approval. Do not push the owner's local working directory directly to `main`.

### Phase A: source intake and establish release baselines

1. Obtain the **new owner-provided source-only ZIP** from the locally patched app or a reviewed branch. Record its SHA-256 and date. Confirm all changes through the final Challenges Hub + Insights refinement, and that no unexpected uncommitted work was omitted. Identify whether the source already includes developer-specific fixes.
2. Identify the active Vercel production deployment SHA/ID and the true `main` tip; verify hosting and Supabase project refs. Reconcile this against the archived `c8e305ba...` **candidate only**. Record any production code changes after Nov 22.
3. Fetch `develop` and inspect current divergence with `main`. Confirm which Nov 19-22 changes are already deployed; build a **true live-production-to-release** diff across source, migrations, feature flags and tests. Avoid resurrecting removed UI due to merge conflicts.
4. Verify `git status --short` and source provenance; remove generated files/secrets from the PR. Regenerate or validate database types only after confirmed migration setup. Update this document with actual SHAs, project refs, migration ledgers and known local browser test results.
5. Choose the intended single-release boundary. This handoff assumes a **combined undeployed release** from Nov 23 onward, including privacy/security changes and final feature removals, not selective cherry-picks of old B06 brackets/Read Next.

### Phase B: complete code/security review on a feature branch from `develop`

1. Work on a new feature branch based on an up-to-date `develop` merge base. Apply/reconcile final source changes in reviewable commits (or reconstruct the final diff from patch manifests). Source ZIPs are **not** a substitute for Git diff review.
2. Verify all 19 top-level migration files exist once in the release tree, and that existing production schema/ledger assumptions are compatible. Never edit already-shipped migration scripts in-place to repair drift; introduce new corrective migrations if needed after review.
3. Check all code writes after B08 direct DML revocations, all Security Definer functions, grants, RLS policies, schema-qualified search paths and old Full/Summary authority. Pay special attention to joined table/RPC behavior across `friendships`, feed reactions/comments, private books, groups and 1v1 scoring.
4. Review library import fill-only semantics, edition snapshot logic, read-pass editing, finish time calculation, security of cover proxy URLs, and potential SSR/redirect abuse.
5. Ensure removed screens/actions actually stay retired: no Read Next, no personal brackets, no custom widget UI, no watchlist/chapter authoring; preserve intended legacy data, old bookmarked-link redirects and still-active reader tools.
6. Run the complete automated checks in Section 10 and fix failures. Include negative tests for cross-account privacy and stale/conflicting writes. Do not approve a PR with unexplained flaky SQL or missing RLS coverage.

### Phase C: migration rehearsal with a nonproduction populated DB

1. Obtain a safe, anonymized or synthetic populated database state representative of production; take a backup and validate restore. Never use real user data in publicly accessible preview.
2. Compare migration version ledger and actual schema to source. Apply the *missing* scripts from Section 6 in timestamp order, including Nov23/24 groups and Dec2/3 finishes/friends/checkpoints. Account for already-applied Nov18/20/21 scripts.
3. Validate notes moved to `book_private_notes`, preserved reviews/journals/shelves/read passes, group membership/invites, offline idempotency, and grants for owner/friend/pending/revoked/group-only.
4. Run `supabase db lint --fail-on error` and `supabase test db`, then repeat with expected old data. Confirm targeted schema changes rather than reset/reseed of a live database.
5. Document migration durations, table locks, major size impact, the no-backward-privacy-access rule, restore/forward-fix strategy and operator runbook. Prevent accidental application to hosted prod from an unreviewed linked CLI.

### Phase D: PR into `develop` and preview validation

1. Open feature branch PR **into `develop`**, with release summary, real baseline diff, exact SQL list, test results and risk checklist. Run CI (`.github/workflows/ci.yml`) and review all migration/SQL/security diffs.
2. After signoff, merge into `develop` through standard review gates. Make sure the preview deployment uses **ReadingRoomDev**, not production. Apply required preview migrations to the reviewed nonproduction DB with a dry-run/backup and verify the ledger.
3. Test the deployed preview with **three isolated test accounts** and all critical cases in Section 10, including privacy across client-side navigation and direct API calls, book finishes, challenges, group forum, migrated private notes, imported dates, local-time feed, and final Insights/removal UI.
4. Record exact preview URL, Vercel deployment ID/SHA, Supabase project ref/ledger, browser versions, SQL/CI outcomes and approvals.
5. Stop and issue a corrective `develop` PR if any blocker fails. Do not bypass SQL failures by hiding controls; do not connect preview to production to make a missing table appear.

### Phase E: reviewed `develop` -> `main` production release

1. Prepare a release PR from **`develop` into `main`**; do not push directly to `main`. Confirm no unrelated changes and preserve the approved final feature-removal scope.
2. Before any new production DB migration, take a proven backup/restore checkpoint, record production schema/ledger, prepare a maintenance/incident plan, and get product + DBA/security approval. Decide schema-first/app-first sequencing based on backward compatibility of the functions/grants. **Especially review the B07 legacy-share revocations and B08 direct session-write revocations**; old code might not work after those migrations.
3. Apply approved outstanding migrations in order to the correct production project with captured operator logs. Verify DB objects/RLS and compare the migration ledger after each required phase. No production `supabase db reset`.
4. Merge the approved PR and deploy/confirm exact Vercel artifact; verify environment variables and provider keys, migration-aware API calls and healthy auth flows.
5. Immediately run production-safe read-only smoke checks: sign-in, Library, viewing Book Details, Log form, Insights, `/challenges` dashboard, group visibility boundaries, non-destructive friend views and password paths. Avoid destructive production fixtures or touching real private data.
6. Monitor runtime/server and Supabase errors, query performance, privileged function failures, migration locks, external lookup quotas, cover proxy/SSR caching and app redirects. Record the release deployment ID/SHA, timestamp, operator, smoke-test results and any follow-up tickets.

### Phase F: rollback and forward-fix strategy

- A **frontend rollback** may be possible, but can be unsafe once Nov23 private notes, B07 friendship security or B08 write privileges have changed. An old app may fail to read owner-only notes, rely on deprecated share grants or try direct session DML.
- Prefer an approved **forward-fix** compatible with the new schema, unless a reviewed restore plan specifically authorizes a DB restore. Reintroducing legacy Full/Summary access to get an old build working is **not** an acceptable privacy rollback.
- Restore/rollback decisions must account for books/sessions/reviews/friend requests/group posts created after deployment. A DB restore may discard those writes. Separate Supabase Storage objects and provider credentials from PostgreSQL dumps.
- Keep event/club history and all owner data unless explicit retention policy and backup/restore steps are approved. Old obsolete reader-tool data is not an emergency rollback mechanism.
- Capture incident severity, stop/go owner and communication plan before applying production SQL.

---

## 13. Practical release signoff record (fill in before main)

| Control or identifier | Current state | Verified by / date / evidence |
| --- | --- | --- |
| Product owner accepts the final feature list, including removed Read Next and brackets | Owner requested final scope; formal deployment signoff **pending** | TODO |
| Latest source ZIP SHA-256 / Git release commit | **Pending actual Windows deliverable** | TODO |
| Reconciled source diff from LIVE production | **Pending** (archived candidate not proof) | TODO |
| Active production Vercel URL / deployment ID / SHA | **Pending** | TODO |
| `main` and `develop` branch SHAs, merge strategy | **Pending** | TODO |
| Actual production Supabase project ref and migration ledger | **Pending** | TODO |
| Preview Supabase project ref and migration ledger | **Pending** | TODO |
| Local migration ledger / owner local test results | Owner confirms latest source patch applied; DB ledger **pending** | TODO |
| Latest schema + SQL/pgTAP tests | **Not verified on live DB** | TODO |
| Full format/lint/typecheck/Vitest/build/legacy CI | **Not verified on final integrated tree** | TODO |
| B07 privacy and legacy-share revocation tests | **Pending 3-account direct API verification** | TODO |
| B08 checkpoint/concurrency/edit/reload test | **Pending runtime verification** | TODO |
| B09 end time provenance and first-start known limitation | **Pending runtime verification**; start time intentionally future scope | TODO |
| Private book notes, imported reviews, group/forums RLS | **Pending** | TODO |
| Metadata/LOB/CSP and error handling | **Pending actual provider/browser verification** | TODO |
| Challenges Hub and final Insights/removals smoke test | **Pending preview verification** | TODO |
| Migration backup / tested restore or forward-fix plan | **Pending** | TODO |
| Approved PR into `develop`, CI and preview | **Not evidenced in current handoff** | TODO |
| Release PR `develop` -> `main`, SQL operator approval | **Not authorized / pending** | TODO |
| Production deployment ID/SHA and smoke test | **Not performed by patch builder / pending** | TODO |
| P-01 Started Reading timestamp and P-02 obsolete data cleanup | **Explicitly known pending improvements, not in release** | Record issue links/owners later |

**Gate:** Do not interpret a patch archive, handoff, developer's code review or green source parser as release signoff. Production deployment is gated on real migrations, security acceptance, full application CI and explicit approvals.

---

## 14. Recommended developer handoff note to accompany the ZIP

> This source represents the next combined release of My Reading Room, developed locally from November 19 through December 3, 2026. The production site was confirmed by the owner to lack Book Groups/Friend Challenges; the actual active production SHA and DB migration ledger still need to be verified. The source includes the November 23/24 community, reading, import, offline and SQL changes plus Batches 01-09 and the final Challenges Hub/Insights refinement. **Final scope removes Read Next, both personal Book-of-Year brackets, configurable widgets, chapter-entry UI and release watchlist**, while preserving historical database records. The owner says the latest refinement patch is applied locally but has not supplied a fresh final ZIP for byte verification. Please reconcile source to live production, review all migrations and security changes, complete CI/pgTAP/three-account staging tests, then use feature PR -> `develop` preview -> `main` release. Do not run destructive migrations/reset existing accounts. Started Reading time and retired-feature DB cleanup are explicitly out-of-scope pending improvements.

---

## 15. References, artifact integrity, and audit trail

### Source documents used to prepare this consolidated handoff

- `MY_READING_ROOM_UNDEPLOYED_RELEASE_HANDOFF_2026-12-02.md` - original 83 KB November 19-December 2 source reconciliation, Git refs, full November 23/24 migration notes and 30-item request inventory. Its December 2 "next patch NOT implemented" statements are **historical**, not current.
- `MY_READING_ROOM_NEXT_PATCH_REQUIREMENTS_2026-12-02.md` - detailed product acceptance matrix D2-01 through D2-30.
- `MY_READING_ROOM_UNDEPLOYED_RELEASE_HANDOFF_AFTER_BATCH01_2026-12-02.md` through `...AFTER_BATCH09_2026-12-03.md` - incremental patch chronology, verification claims and migration prerequisites. Older descriptions are superseded by final refinements.
- `MY_READING_ROOM_UNDEPLOYED_RELEASE_HANDOFF_AFTER_INSIGHTS_REFINEMENT_2026-12-03.md` - the latest pre-consolidation rolling handoff. Its leading section describes the final removals and Insights placement; its appended older sections must not overrule the latest.
- `My_Reading_Room_Challenges_Hub_Fix/MY_READING_ROOM_UNDEPLOYED_RELEASE_HANDOFF_AFTER_CHALLENGES_HUB_2026-12-03.md` - dedicated Challenges Hub replacement for the redirect-only hotfix.
- In-repo `README.md`, `SECURITY.md`, `docs/READING_ROOM_FEATURES.md`, `docs/COMMUNITY_REFRESH_HANDOFF.md`, `docs/LOCAL_IMPLEMENTATION_HANDOFF_2026-11-24.md`, `docs/SESSION_AND_SERIES_MIGRATIONS.md`, `docs/SERIES_CATALOG_SETUP.md`, `.github/workflows/ci.yml`, `supabase/migrations/` and `supabase/tests/`.
- Reconstructed final source in this working environment under `readingroom_refinement_work/updated` was inspected for routes, modules, package versions and migration/test inventory. **This is not a fresh audit of the owner's exact Windows source ZIP or a live Vercel/Supabase deployment.**

### Patch archives and baseline (SHA-256)

The appendix below is an integrity inventory of the archives visible when this document was generated. Compare these hashes with the actual files delivered, especially if an installer hash conflict occurs. Hashes identify archive bytes, not a merged Git commit or successful DB migration.

| Artifact | Size (bytes) | SHA-256 | Baseline / role |
| --- | ---: | --- | --- |
| `ReadingRoom-source-only(1).zip` | 18,520,604 | `4d2b4d57d90fdd1adf3c60614277b6d0e62abd83a22dd9acdbac31e6d3e85bc0` | Original base for Dec patches; contains Nov23/24 work |
| `My_Reading_Room_Dec02_Batch01_Patch.zip` | 74,529 | `91dab0ebd9cd99a47f0a701fbadcc9bcf36b89b27464299fa8ec03b93e281bf9` | Incremental after original |
| `My_Reading_Room_Dec02_Batch02_Patch.zip` | 93,342 | `a493f2f2ea60bf32e20be66288a67ea624c617298476a534ec0c736f43d6983a` | Incremental after B01 |
| `My_Reading_Room_Dec02_Batch03_Patch.zip` | 102,841 | `174241c6352e16000ecf6c97dbbec0906ad22e7f3f983d0abf7c1c1f1e1ee040` | Incremental after B02 |
| `My_Reading_Room_Dec02_Batch04_Patch.zip` | 65,548 | `f2a648fdf464974a4988f18c052056008c3e9c93d454d379eafbdbd19420c9fa` | Incremental after B03 |
| `My_Reading_Room_Dec02_Batch05_Patch.zip` | 110,651 | `c0a50005543f2cf2aea31accb9aed7b9fac667c36491abfd773d93f65f73a8e8` | Incremental after B04 |
| `My_Reading_Room_Dec02_Batch06_Patch.zip` | 117,222 | `1a79679c79116bc2c7aeb90ee58011b31aa13522a0f6a640a1742f7049634711` | Incremental after B05 |
| `My_Reading_Room_Dec02_Batch07_Patch.zip` | 130,588 | `a1cb2974f58db3c5d4478eb3180f9a785b5a03a00e13e4308565df0c2845b2ac` | Incremental after B06 |
| `My_Reading_Room_Dec02_Batch08_Patch.zip` | 45,644 | `a5ab7afd9fbb5a0b4052d05913bcbf7757f55151ced05aba790594c7342d9e66` | Incremental after B07 |
| `My_Reading_Room_Challenges_404_Hotfix.zip` | 2,665 | `7b564d3eefc863b11163379b9fd9882e9766ec0a826607b8bc4e8eb811f48770` | After B08, before B09 |
| `My_Reading_Room_Dec03_Batch09_Patch.zip` | 120,814 | `dcc684df6cb1f44729c300d35bb62c23c54e8eb15b470e76b8f3d6549c18d372` | After B08 + redirect hotfix |
| `My_Reading_Room_Challenges_Hub_Fix_Patch.zip` | 34,161 | `e2a5034544285d091d029eee6338c00ebb20ffaf5cef7d00be7dfe59462317cc` | Optional separate hub route after B09 |
| `My_Reading_Room_Challenges_Hub_And_Insights_Refinement_Patch.zip` | 133,742 | `9f451a6739503d559f635d403bc35b81a58631b11f3f570fd10a54dbbadc7a97` | Use only without prior dedicated Hub |
| `My_Reading_Room_PostHub_Insights_Refinement_Patch.zip` | 114,843 | `9749710349b73ef447bb555364d7e14f0e1feee41064eff7ce9e3ffc66f08b69` | Use only if dedicated Hub already present |

### Existing SQL regression test files

The reconstructed final `supabase/tests/` tree includes:

- `00_schema_security.test.sql` - schema grants/security;
- `01_cross_user.test.sql` - account isolation;
- `02_sharing.test.sql` - accepted-friend/legacy-grant privacy (including B07 cases);
- `03_reading_progress.test.sql` and `04_edit_reading_sessions.test.sql` - checkpoint/session edits;
- `05_reviewed_library_updates.test.sql` and `06_new_reading_features.test.sql` - reviewed imports, logging/reader tools;
- `07_reader_community.test.sql` - groups, competition and club;
- `08_offline_session.test.sql` - offline receipts;
- `09_flexible_community_dates.test.sql` - retrospective/flexible competition dates;
- `10_session_progress_integrity.test.sql` - B08 transactional checkpoint cases;
- `11_session_derived_finish_time.test.sql` - B09 derived completion-time cases.

The codebase contains additional `src/lib/__tests__/*.test.ts` files for algorithms/acceptance across imports, goals, community, logging, metadata, recap, chart and date scopes. Some old personal-bracket/Read Next tests were removed with the final refinement; confirm any remaining tests reflect **current** product behavior.

### Document maintenance rule

Update this single file with actual code SHA, exact deployed source, migration state, CI/pgTAP/preview results and final feature scope **before** promoting the release. Do not append another historical handoff without reconciling outdated status claims. In this document, the latest final-state decisions and explicit pending items override earlier implementation history.

**End of comprehensive handoff.**
