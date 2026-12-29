# Guide for agents changing My Reading Room

Read this before changing any screen. It is short on purpose; the details are in
[`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md).

## Before you start

1. **Open (or find) a GitHub issue** describing the change, and work on a branch off `develop`.
   `main` is production. Don't push, open pull requests or touch a remote database without the
   maintainer saying so.
2. Read `AGENTS.md`: this Next.js version differs from your training data; its guides are in
   `node_modules/next/dist/docs/`.
3. Find the layout on the design canvas linked in `DESIGN_SYSTEM.md`. If a screen isn't drawn
   there, keep the current form and give it the shared colours, fonts and buttons.

## Rules that matter most

- **Numbers come from `src/lib/`, never from a component.** Don't change a calculation to make a
  layout work. If a test about reading numbers fails after a visual change, the change is wrong.
- **Never guess a number.** If there is no measured data (speed, page count, start time), hide the
  line instead of estimating.
- **Privacy is enforced in the database (RLS) and on the server.** Friends' raw books and
  sessions stay on the server; notes are never shown to anyone but their owner.
- **Colours are tokens** (`var(--color-…)` from `design-tokens.css`). Don't add fixed hex values to
  CSS. Gold is never text on paper.
- **Fonts:** Fell for titles only and never bold; Newsreader for everything else (18px body,
  16px minimum); Pen only for short notes at 24px or more.
- **Paint goes behind words, never on them:** use `.btn-paint`, `.paint-bg`, `.paint-track` or a
  `::before` layer with `filter: url(#paint)`. Large areas use the texture tiles, not live filters.
- **Accessibility:** 44px targets, visible focus, selected states not by colour alone, chart
  values as text, works at 375 / 768 / 1280px with no sideways scrolling.
- **Forms:** never put a `key` that changes on save on the form itself (the success message is
  lost); key only the fields if they need refreshing.
- **Comments:** give every major function or shared component a one- or two-line comment saying
  what it is for. Match the surrounding code's style.

## Before you finish

```bash
npm run format:check && npm run lint && npm run typecheck && npm test
supabase db reset && supabase db lint --fail-on error   # only if you changed the database
```

Check the change in a real browser at laptop and phone width, signed in as a local test reader,
and say plainly in the issue or pull request what you checked and what you didn't.
