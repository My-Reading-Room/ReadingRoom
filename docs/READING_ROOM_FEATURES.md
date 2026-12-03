# Reading Room feature rollout

Apply migrations 20261123050000 through 20261123070000 before deploying the matching application. Apply the four earlier batches first. The book note migration moves existing personal book notes to an owner-only table. Existing note writes are redirected to the new table and the matching app reads and exports them. Reviews and explicitly shared journal entries are available only to readers with current Full access. Publishing a review requires its own visibility choice. Unpublishing, deleting, or revoking Full access takes effect on the next read.

| Draft | Entry point and operating details |
| --- | --- |
| 08 | Write a review in Book Details. Private drafts and Full-shared posts have separate timestamps from completion. Review imports are explicit and private until published. |
| 09 | Open Compare Friends to create a 1v1 invitation or respond to a pending one. Participants share their scores. Blocking cancels open events between the pair. |
| 10 | Open Book Groups between Compare Friends and Recaps. Owners can rotate invite codes, remove members, transfer ownership, or delete the group. Existing two-person circles keep their rules. |
| 11 | Group owners schedule challenges for minutes, dated completions, goal days, or tracked pages and monthly or yearly awards. Members opt into each event. Group results expose participant names and numeric scores. |
| 13 | Open the bracket from annual Reading Replay. Monthly slots use dated completions and distinguish rereads. Empty slots advance the other contestant. Two rounds yield up to three finalists, with an optional wildcard semifinal round. |
| 22 | In My Library, preview Goodreads activity before saving it to your private timeline. Rows missing titles remain visible as unmatched. Timestamps are UTC activity times. |
| 23 | From Insights, set weekly minutes, weekly tracked print pages, and annual dated book goals. Historical imports accept `TITLES_READ_YEAR_YYYY` entries and skip existing annual goals. |
| 24 | From My Library, select Read Next for an explained suggestion from your TBR. Skip, favorite, or queue it explicitly. |
| 25 | From Book Details, add or search personal reflections and highlights. Share each entry separately with Full viewers and mark spoilers as needed. |
| 26 | From Book Details, choose a daily pace, mode, or deadline. Forecasts need at least three qualifying measured sessions on different days in the current pass. Edition switches exclude archived sessions. |
| 27 | Follow a series or author in Release Watchlist and record releases from publisher or catalog sources. Multiple entries for the same normalized author, series, and title are deduplicated. Confirmation and preorder links are reader-supplied. Confirmed future releases can be downloaded as opt-in calendar reminders. |
| 28 | Keep Log Reading open while offline to save new sessions to the device queue. Reconnect on Log Reading to sync. Concurrent changes require review. Signing out clears pending local logs, so sync before signing out. The service worker still avoids caching signed-in pages. |
| 31 | Find longest session, busiest day, and a reading badge in completed Replays. Dates come from recorded session dates, even across midnight. Ties use the earliest date for the personal card and shared winners for group awards. |
| 34 | Open Customize My Insights to choose, size, and reorder ten widgets, set a default date range, or reset the synced layout. Quick Summary and Detailed Insights remain available from Insights. |

Competition dates use a single UTC calendar, with Sunday-start weeks. Session scores use the calendar date recorded on each log and admit rows created through two grace days. An eligible participant finalizes after that period. Scores remain provisional until finalized, when numbers are stored with the event. Tracked-page challenges exclude estimates and audiobook-only page equivalents. Longest session and busiest day use positive logged duration. Night Owl requires five recorded start times and at least 60% known-time coverage. Weekend Reader requires five sessions. Personal Night Owl requires at least half of recorded starts at or after 9 p.m. Weekend Warrior and Audiobook Adventurer require 60% of logged minutes in the corresponding category.

## Release sources

Open Library offers interactive metadata lookup and documents usage limits. The Internet Archive does not assert new rights over its database and notes that some source contributions may carry existing rights. Its general work and edition catalog does not provide a guaranteed future-installment feed. The watchlist uses explicit bibliographic links and confirmation flags. Automated monitoring and reminders need a provider with dependable forthcoming-title coverage and an approved scheduling mechanism.

- [Open Library API and usage guidance](https://openlibrary.org/developers/api)
- [Open Library licensing](https://openlibrary.org/developers/licensing)

For an app rollback, retain the database migrations to preserve saved entries and competition results. A version predating the book note split cannot display migrated notes. Export an owner backup before removing any storage or restoring an older schema.
