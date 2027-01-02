# My Reading Room · Design System

**Version 3.0 (2026-12-29), the painted redesign.** Layouts come from the design canvas
(<https://claude.ai/artifact/XzohLVxtFcQLtKoheKWEaw>); this file says how they are built in code.
The pre-2026 green design and the legacy feature notes are in
[`DESIGN_SYSTEM_LEGACY.md`](DESIGN_SYSTEM_LEGACY.md).

The redesign changed how the app looks and how people move around it. Reading calculations,
saved data and privacy rules did not change: if a visual change ever alters a number, a test in
`src/lib/__tests__/` should fail.

## 1. Character

A warm, hand-made reading room: paper, a green wall, painted spines on a wooden shelf, a candle
for the daily goal. Words are plain and friendly ("Twelve more minutes with *Dune* tonight?").
The app never guesses numbers: a line without real data (for example hours left without
measured reading speed) is hidden, not estimated.

## 2. Colour tokens

All colours live in `src/app/design-tokens.css`. Component CSS uses the variable names, never
fixed hex values (charts in SVG attributes are the exception; they use the same hex values).

| Token | Value | Used for |
| --- | --- | --- |
| `--color-background` | `#f5efdf` | Paper behind everything |
| `--color-text` | `#26352b` | Body text |
| `--color-muted` | `#55604f` | Quieter text |
| `--color-primary-dark` | `#1f4131` | Headings, the green wall (`--wall-*` at other times of day) |
| `--color-primary` | `#9c432b` | Clay: main buttons, progress (it was green before 2026) |
| `--color-link` | `#8f3c25` | Links, the selected tab |
| `--color-accent` | `#e3a857` | Gold: Log reading button, first book in charts. **Never text on paper** (1.8:1) |
| `--color-teal` | `#1f6b82` | Second book in charts, reading in format charts |
| `--color-wood` | `#a8703c` | Shelf board |
| `--color-line` | `#5b4a36` | Inked rules, field underlines |
| `--color-danger` | `#7a2a1c` | Delete/remove buttons (always with words) |
| `--color-surface` / `-sunk` | `#fcf7eb` / `#ece3cb` | Raised cards / recessed panels and tracks |
| `--color-border`, `--color-line-soft` | `#d9cdb2`, `#8b7a5c` | Quiet borders, dotted list rules |
| `--color-cream` | `#fff6e4` | Text on clay and on the wall |
| `--color-ink-on-gold` | `#2b1a0e` | Text on gold |
| `--color-focus` | `#c7772e` | Keyboard focus ring (gold `#f3c67b` on the wall) |

Readable pairs are enforced by `src/app/__tests__/design-tokens.test.ts` (4.5:1 or better).
Spine paints and their ink are tested in `src/lib/__tests__/shelf-header.test.ts`.

Chart colours: books take `BOOK_CHART_PALETTE` in `src/lib/book-chart-colors.ts` (gold first,
then teal). Formats: reading teal, listening gold, both clay (`insights/context.ts`, and the
`--color-chart-*` tokens). The daily-goal line stays a dashed amber `#b67b39`.

## 3. Type

Loaded with `next/font` in `src/app/layout.tsx`, so the fonts are served from our own origin
(the CSP allows `font-src 'self'` only).

| Token | Font | Use |
| --- | --- | --- |
| `--font-heading` | IM Fell DW Pica | Page titles (`.page-title`), section titles, spine titles. One weight: **never bold** (`font-synthesis: none` stops fake bold) |
| `--font-body` | Newsreader | Everything else, including buttons and fields. 18px body, 16px minimum |
| `--font-hand` | Nanum Pen Script | Short notes of a few words, 24px or larger (`.hand-note`) |

## 4. Painted edges and textures

- `src/components/PaintFilters.tsx` renders hidden SVG filters once: `#paint` (brush texture and
  rough edge), `#cut` (rough edge only), `#wall` (soft texture for wide green panels).
- Put the filter on an **empty layer behind the words** (`::before`), never on text, which would
  blur. Shared classes in `src/app/paint.css`: `.btn-paint` (clay; `.gold`, `.danger`),
  `.btn-link`, `.paint-bg`, `.paint-track` + `.paint-fill`, `.paint-wall`, `.hand-note`,
  `.page-title`, `.back-link`.
- Large areas use pre-rendered tiles instead of live filters (smooth scrolling on phones):
  `public/textures/paper-grain.webp` on `:root`, `public/textures/wall.webp` on `.paint-wall`.
- Painted controls keep a real border in Windows High Contrast (`forced-colors`).

## 5. Logo

The mark is an open book with a door in the middle. App icons live in `public/`
(`favicon.ico`, `favicon.svg`, `apple-touch-icon.png`, `icon-192/512.png`,
`icon-maskable-192/512.png`, `icon.svg`), wired up in `src/app/layout.tsx` and
`src/app/manifest.ts`. For pages, use `public/brand/logo.svg` on paper and
`public/brand/logo-on-dark.svg` on the green wall; it sits beside the "reading room." words,
which name the link, so its alt text is empty. The source set (one-colour versions too) is
kept outside the repo. When the icons change, raise `VERSION` in `public/sw.js`.

## 6. Shared pieces

| Piece | Where | Notes |
| --- | --- | --- |
| `ShelfHeader` | `src/components/shelf/` | Laptop header: name, menu, Log reading, avatar (Settings), scrolling shelf, filters and search |
| `ShelfStack` | `src/components/shelf/` | Phone strip, stays at the top (`--sticky-header` is its height); opens over the page to an overview, then "Show all" (50 at a time) |
| `BookSpine` | `src/components/shelf/` | Upright on the shelf, lying flat in the stack; a link with a full label |
| `PhoneNav` | `src/components/shelf/` | Today, Insights, Log (gold), Friends, Groups |
| `BookCover` | `src/components/` | While loading: the spine colour, painted, no text. Loaded: the image. No cover or a failed one: the spine's brush texture with title and author |
| `Avatar` | `src/components/` | The reader's picture (`public/avatars/*.svg`, grouped by theme in `src/lib/avatars.ts`; the picker in Settings shows one theme at a time) or their initials |
| `Surroundings` | `src/components/` | Around the app and sign-in layouts: sets the wall shade by time of day, and gives drawings the time and season through `useSurroundings()`. Both come from the clock and time zone only (`src/lib/surroundings.ts`) |
| `ShelfOrnament` | `src/components/shelf/ShelfDecor.tsx` | Any item that stands between the books. Items, sizes and spacing are in `src/lib/shelf-decor.ts`, drawings in `public/shelf/`; the orange cat, leafy plant and window are painted in code and follow the time of day and season, the window has a fixed spot on every shelf and can't be taken off, and candles, lamp and lantern are lit in the evening and at night |
| `SeasonBoard` | `src/app/(app)/groups/` | Group leaderboard: podium, ranking and each player's points; rules and scoring in `src/lib/season.ts` |
| `TodayScene` | `src/components/` | Goal drawing by Insights' five times of day: mug (morning), sun (midday), flower (afternoon), sunset (evening), `TodayCandle` (night), each with a goal-met ending and the season around it (`SeasonTouches.tsx`); the caption beside it states the numbers |
| `WeekStack` | `src/app/(app)/today/` | This week's minutes stacked by book, values written as text |

There is no drag-to-arrange view (removed 2026-12-29); `user_books.shelf_order` is kept and
still orders the shelf. Shelf rules (order, size, colour, symbol, wording) are pure functions in
`src/lib/shelf-header.ts`. The shelf loads only its 12 columns (`getShelfBooks()`), inside
`<Suspense>`, and every action that changes something it shows calls `revalidateShelf()`.

## 7. Pages

| Address | Page |
| --- | --- |
| `/` | Today, or Welcome when the library is empty |
| `/today` | Today |
| `/insights`, `/insights/habits`, `/pace`, `/books`, `/replay` | Insights; filters in the address (`useInsightFilters`). Replay is the current year so far and exists only December 10–31 (`replayWindowOpen`) |
| `/books` | Every book: list, filters and bulk shelving |
| `/books/add` (`?section=import`, `shelves`) | Add a book, import, your shelves |
| `/books/[id]`, `/books/[id]/edit` | A book; editing it |
| `/log`, `/log/timer?book=`, `/log/history` | Log reading, the stopwatch, the reading journal |
| `/friends`, `/friends/reviews`, `/challenges`, `/compare` | Friends in four sections |
| `/friends/[id]` | A friend's room (non-friends get 404) |
| `/groups`, `/groups/[id]` | Groups |
| `/settings` | Your animal, your shelf, account, friends |
| any unknown address, `notFound()` | 404 (`app/not-found.tsx`): the sleeping cat, "Sorry, nothing here!", no shelf header |

Old addresses (`/library…`, `/shelf`, `/recaps`, `/friends?view=`) redirect temporarily (307)
via `src/lib/legacy-redirects.ts`, keeping their query strings.

## 8. CSS files

`design-tokens.css` → `globals.css` (base, forms, auth) → `components.css` (older shared
components, now on tokens) → `paint.css` → `shelf-nav.css` → `today.css` → `book.css` →
`log.css` → `insights.css` → `friends.css` → `paper.css`. New page styles go in the file for that area.

`paper.css` restyles the older shared components as **paper sections**: no boxes or tiles. A
`.card` is a section under a hand-inked rule with a Fell title; numbers (`.kpi-num`, speed
values, feed counts) are handwritten in clay; bars are a rough track with a painted fill; pills
are small painted patches; `.btn.primary` is the painted clay button and other `.btn`s are
underlined text actions; toggles (`.segmented`, feed filters) are underlined choices; list items
and table rows are separated by dotted rules. New screens should use this look rather than
adding bordered, rounded boxes.

## 9. Accessibility checklist (every page)

- Works at 375px, 768px and 1280px wide with no sideways page scrolling.
- Every button and link is at least 44px tall.
- Keyboard focus is easy to see (`:focus-visible` ring), including on spines.
- Selected states never rely on colour alone: bold plus underline, or a gold patch plus bold.
- Motion respects `prefers-reduced-motion` (the shelf arrows jump instead of gliding).
- Chart values appear as text, not only as bar height or shade.
- `[hidden]` always hides, whatever a component's `display` rule says.

## 10. Not yet drawn

Kept as they were, in the new colours and fonts: changing a book's edition, writing a review,
putting a book on one of your shelves from its page, correcting the dates of an earlier
reading and scanning a barcode. Insights' inner sections and Settings now use the paper-section
look (`paper.css`) without their own artboards.
