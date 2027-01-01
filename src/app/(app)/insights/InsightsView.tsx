"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";

import { BookCover } from "@/components/BookCover";
import { Modal } from "@/components/Modal";
import type { InsightsData } from "@/data/insights";
import { useInsightFilters } from "@/hooks/useInsightFilters";
import { useInsightsContext } from "@/hooks/useInsightsContext";
import { bookChartColors } from "@/lib/book-chart-colors";
import { STATUS_TEXT } from "@/lib/book-display";
import {
  combinedPageTotals,
  datesBetween,
  formatTime,
  modeOf,
  pageTotals,
  periodAnchor,
  shortDate,
  streaks,
  sumOf,
} from "@/lib/insights-period";
import { insightBooks } from "@/lib/library-drilldown";
import { annualGoalPercent, completedBooksInYear, readingPasses } from "@/lib/reading-history";
import { bookActivitySummary, dailyReadingGoalStats } from "@/lib/reading-metrics";
import { overviewPeriod } from "@/lib/reading-replay";
import { numberInWords } from "@/lib/today";
import type { IsoDate } from "@/lib/types";
import { Rating } from "@/components/Rating";

import { ActivityChart, GoalVsActualChart, Heatmap, Kpi } from "./charts";
import { MODE_TEXT, SPEED_KEYS, type ModeFilter } from "./context";
import { AnnualGoal, DailyGoalForm } from "./GoalForms";
import { InsightsNav } from "./InsightsNav";
import { PeriodPager, PeriodRecap } from "./PeriodRecap";
import { briefModel } from "./replay/model";
import { BookDaysCard, HabitsSection, LibrarySection, SpeedPanel } from "./sections";

type Drill = { kind: string; value: string; label: string };
export type InsightSection = "overview" | "habits" | "pace" | "books" | "friend";

const TITLES: Record<Exclude<InsightSection, "overview" | "friend">, string> = {
  habits: "When you read",
  pace: "How fast you read",
  books: "Your books, up close",
};
const SECTION_LINKS = [
  {
    href: "/insights/habits",
    label: "Habits",
    text: "Time of day, day of week, session length, 12 week consistency and goal history",
  },
  {
    href: "/insights/pace",
    label: "Pace",
    text: "Speed by format, book and genre, and how many days each book takes you",
  },
  {
    href: "/insights/books",
    label: "Books",
    text: "Genres, ratings, series, rereads, and how long books wait for you",
  },
  {
    href: "/insights/replay",
    label: "Replay",
    text: "Your whole year told as a story, one card at a time",
  },
];
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * One Insights section (Overview, Habits, Pace or Books). Filters live in the
 * address via useInsightFilters; every chart reads the shared ctx from
 * useInsightsContext, so the numbers match across sections.
 */
export function InsightsView({
  data,
  today,
  section,
}: {
  data: InsightsData;
  today: IsoDate;
  section: InsightSection;
}) {
  const thisYear = Number(today.slice(0, 4));
  const filters = useInsightFilters(thisYear);
  const { period, book: bookFilter, mode, metric, update } = filters;
  // Only the owner steps back through weeks and months; a friend's room shows the current one.
  const own = section !== "friend";
  const anchor = periodAnchor(own && period !== "year" ? filters.end : null, today);
  // A week or month counts its books in the year it belongs to.
  const year = period === "year" ? filters.year : Number(anchor.slice(0, 4));
  const [showAllBookDays, setShowAllBookDays] = useState(false);
  const [drill, setDrill] = useState<Drill | null>(null);
  const openDrill = useCallback(
    (kind: string, value: string, label: string) => setDrill({ kind, value, label }),
    [],
  );
  const ctx = useInsightsContext(
    data,
    today,
    { period, anchor, year, book: bookFilter, mode: mode as ModeFilter, metric },
    openDrill,
  );

  const { entries, spec } = ctx;
  const past = spec.end < today;
  // The recap sums up everything read, so it steps aside while a filter is on.
  const withRecap = section === "overview" && bookFilter === "all" && mode === "all";
  const recap = useMemo(
    () =>
      withRecap && period !== "year"
        ? briefModel(data, today, overviewPeriod(period, spec.end, today))
        : null,
    [data, period, spec.end, today, withRecap],
  );
  const minutes = sumOf(entries, "duration_minutes");
  // Percentage logs add estimated pages to progress (labelled), never to speed.
  const pageProgress = combinedPageTotals(entries);
  const pages = pageProgress.combined;
  const pagesLabel =
    pageProgress.estimated > 0 ? "Pages progressed (incl. estimates)" : "Pages progressed";
  const pageEntries = entries.filter((s) => s.pages_read != null && modeOf(s) !== "audiobook");
  const pageMinutes = sumOf(pageEntries, "duration_minutes");
  const totals = pageTotals(entries);
  const activeDays = new Set(entries.map((s) => s.session_date)).size;
  const streak = streaks(
    data.sessions.filter(
      (s) =>
        (mode === "all" || modeOf(s) === mode) &&
        (bookFilter === "all" || s.user_book_id === bookFilter),
    ),
    today,
    ctx.trackingStart,
  );
  const complete = completedBooksInYear(data.books, year);
  // Each year has its own goal; a year without one says so instead of borrowing a number.
  const goal = Number(data.goals.find((g) => Number(g.year) === year)?.books_target) || null;
  const pct = goal ? annualGoalPercent(complete.length, goal) : null;
  const dailyTarget = ctx.targetForDate(today);
  const goalOptions = {
    targetMinutes: 30,
    goalHistory: ctx.goalHistory,
    today,
    activeFrom: ctx.trackingStart,
  };
  const dailyGoal = dailyReadingGoalStats(data.sessions, goalOptions);
  const periodGoal = dailyReadingGoalStats(data.sessions, {
    ...goalOptions,
    periodStart: spec.start,
    periodEnd: spec.end,
  });
  // A goal changed part-way through the period has no single number to name.
  const targets = new Set(
    datesBetween(spec.start, past ? spec.end : today)
      .filter((d) => !ctx.trackingStart || d >= ctx.trackingStart)
      .map(ctx.targetForDate),
  );
  const goalName = targets.size === 1 ? `${[...targets][0]} minute goal` : "daily goal";
  const goalPercent = Math.min(100, Math.round((100 * dailyGoal.todayMinutes) / dailyTarget));
  const periodBooks = new Set(entries.map((s) => s.user_book_id)).size;
  const top = data.books
    .map((b) => ({ b, ...bookActivitySummary(entries, { bookId: b.id }) }))
    .filter((x) => x.minutes > 0)
    .sort((a, b) => b.minutes - a.minutes);
  const colors = bookChartColors(data.books, entries);
  const rated = data.books.filter((b) => b.rating != null);
  const ratings = new Map<number, number>();
  rated.forEach((b) => ratings.set(Number(b.rating), (ratings.get(Number(b.rating)) ?? 0) + 1));
  const rankMax = Math.max(1, ...top.map((x) => x.minutes)),
    rateMax = Math.max(1, ...ratings.values());
  const drillBooks = drill
    ? insightBooks(data.books, { kind: drill.kind, value: drill.value, today })
    : [];
  const pace = pageMinutes ? totals.physical / (pageMinutes / 60) : null;

  const title =
    section === "overview" || section === "friend"
      ? period === "week"
        ? "How the week went"
        : period === "month"
          ? "How the month went"
          : `How ${year} went`
      : TITLES[section];

  const filtersBlock = (
    <div className="insights-filters">
      <div className="insights-toggle" role="group" aria-label="Period">
        {(
          [
            ["week", "Week"],
            ["month", "Month"],
            ["year", "Year"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={period === id}
            onClick={() => update({ period: id, end: "" })}
          >
            {label}
          </button>
        ))}
      </div>
      {period === "year" && (
        <select
          className="select insights-select"
          aria-label="Year"
          value={year}
          onChange={(e) => update({ year: e.target.value })}
        >
          {Array.from({ length: 7 }, (_, i) => thisYear - i).map((y) => (
            <option key={y}>{y}</option>
          ))}
        </select>
      )}
      <select
        className="select insights-select"
        aria-label="Filter by book"
        value={bookFilter}
        onChange={(e) => update({ book: e.target.value })}
      >
        <option value="all">All books</option>
        {[...data.books]
          .sort((a, b) => a.title.localeCompare(b.title))
          .map((b) => (
            <option key={b.id} value={b.id}>
              {b.title}
            </option>
          ))}
      </select>
      <select
        className="select insights-select"
        aria-label="Filter by format"
        value={mode}
        onChange={(e) => update({ mode: e.target.value })}
      >
        <option value="all">Every format</option>
        {SPEED_KEYS.map((k) => (
          <option key={k} value={k}>
            {MODE_TEXT[k]}
          </option>
        ))}
      </select>
    </div>
  );

  const header = (
    <header className="insights-head">
      <h1 className="page-title">{title}</h1>
      <p className="insights-sub">
        {spec.label}
        {ctx.trackingStart ? ` · Tracking since ${shortDate(ctx.trackingStart)}` : ""}
      </p>
      <InsightsNav />
      {filtersBlock}
      {own && period !== "year" && (
        <PeriodPager data={data} today={today} kind={period} spec={spec} update={update} />
      )}
    </header>
  );

  const metricToggle = (
    <div className="insights-toggle" role="group" aria-label="Measure">
      {(["minutes", "pages"] as const).map((m) => (
        <button
          key={m}
          type="button"
          aria-pressed={metric === m}
          onClick={() => update({ metric: m })}
        >
          {m === "minutes" ? "Time" : "Pages"}
        </button>
      ))}
    </div>
  );

  const drillModal = drill && (
    <Modal title={drill.label} onClose={() => setDrill(null)}>
      <p className="section-sub">
        {drillBooks.length} book{drillBooks.length === 1 ? "" : "s"} in this group. Select a book to
        view its details.
      </p>
      <div className="insight-drilldown-list">
        {drillBooks.length ? (
          drillBooks.map((b) => (
            <Link key={b.id} href={`/books/${b.id}`} className="insight-drilldown-book">
              <BookCover title={b.title} author={b.author} coverUrl={b.cover_url} size="small" />
              <span>
                <strong>{b.title}</strong>
                <small>
                  {b.author || "Unknown author"} ·{" "}
                  {STATUS_TEXT[b.status as keyof typeof STATUS_TEXT] ?? b.status}
                  {b.rating != null && (
                    <>
                      {" · "}
                      <Rating value={Number(b.rating)} />
                    </>
                  )}
                </small>
              </span>
              <span aria-hidden="true">›</span>
            </Link>
          ))
        ) : (
          <p className="notice">No matching books in the current library.</p>
        )}
      </div>
    </Modal>
  );

  // Overview
  const lead = top[0];
  const leadShare = lead && minutes ? Math.round((lead.minutes / minutes) * 100) : 0;
  // The same count as the recap's sentence, so the two always agree.
  const daysRead = recap?.activeDays ?? activeDays;
  const otherPages = [
    totals.audioEquivalent > 0 && `${totals.audioEquivalent.toLocaleString("en-US")} by audiobook`,
    pageProgress.estimated > 0 && `${pageProgress.estimated.toLocaleString("en-US")} estimated`,
  ].filter(Boolean);
  const pagesNote = otherPages.length ? `including ${otherPages.join(" and ")}.` : "read.";
  const timeWithBooks = `${formatTime(minutes)} with ${periodBooks} ${periodBooks === 1 ? "book" : "books"}`;
  const sessionsText = `${numberInWords(entries.length)} ${entries.length === 1 ? "session" : "sessions"}`;
  const overviewBody = (
    <>
      <section className="insights-lead" aria-labelledby="insights-headline">
        <h2 id="insights-headline">
          {recap?.headline ??
            (minutes ? timeWithBooks : past ? `A quiet ${period}` : "Nothing logged yet")}
        </h2>
        <p className="insights-sub">
          {!entries.length
            ? past
              ? "No reading was logged."
              : "Log a session and this period fills in."
            : recap?.headline
              ? `${minutes ? `${timeWithBooks}, over` : "Over"} ${sessionsText}.`
              : `${capital(sessionsText)} over ${numberInWords(activeDays)} ${activeDays === 1 ? "day" : "days"}.${
                  lead ? ` ${lead.b.title} took ${leadShare}% of your time.` : ""
                }`}
        </p>
        <div className="insights-chart">
          <div className="insights-chart-head">{metricToggle}</div>
          <ActivityChart ctx={ctx} />
        </div>
      </section>

      <section className="insights-stats" aria-label="Key numbers">
        <div>
          <p className="insights-stat">
            {daysRead} of {periodGoal.evaluatedDays} days
          </p>
          <p>with reading{past ? "" : " so far"}.</p>
        </div>
        <div>
          <p className="insights-stat">
            {periodGoal.daysMet} of {periodGoal.evaluatedDays} days
          </p>
          <p>
            met your {goalName}.{" "}
            {past
              ? ""
              : dailyGoal.currentGoalStreak > 0
                ? `Your streak is ${dailyGoal.currentGoalStreak} ${dailyGoal.currentGoalStreak === 1 ? "day" : "days"}${dailyGoal.metToday ? "." : ", and today still counts."}`
                : dailyGoal.metToday
                  ? "Today counts."
                  : "Read today to start a new streak."}
          </p>
        </div>
        <div>
          <p className="insights-stat">{formatTime(minutes)}</p>
          <p>reading time.</p>
        </div>
        <div>
          <p className="insights-stat">
            {pages.toLocaleString("en-US")} {pages === 1 ? "page" : "pages"}
          </p>
          <p>{pagesNote}</p>
        </div>
        <div>
          <p className="insights-stat">
            {pace != null ? `${pace.toFixed(1)} pages an hour` : "No pace yet"}
          </p>
          <p>
            {pace != null
              ? `from ${totals.physical} pages read. Audiobook time is left out.`
              : "Log pages with your minutes to measure it."}
          </p>
        </div>
        <div>
          <p className="insights-stat">
            {goal
              ? `${complete.length} of ${goal} books`
              : `${complete.length} ${complete.length === 1 ? "book" : "books"}`}
          </p>
          <p>
            finished in {year}
            {year === thisYear ? " so far" : ""}.{!goal && " No reading goal was set."}
          </p>
        </div>
      </section>

      {recap && period !== "year" && (
        <PeriodRecap recap={recap} kind={period} ownerId={data.ownerId} />
      )}

      {data.editable && (
        <details className="book-fold insights-goals">
          <summary>Change your goals</summary>
          <div className="insights-goal-forms">
            <AnnualGoal year={year} thisYear={thisYear} target={goal} />
            <DailyGoalForm target={dailyTarget} />
          </div>
        </details>
      )}

      {section !== "friend" && (
        <nav className="insights-more" aria-label="Look closer">
          {SECTION_LINKS.map((l) => (
            <Link
              key={l.href}
              // Filters travel along, except into Replay (it has its own period).
              href={filters.query && l.label !== "Replay" ? `${l.href}?${filters.query}` : l.href}
            >
              <strong>{l.label}</strong>
              <span>{l.text}</span>
            </Link>
          ))}
        </nav>
      )}
    </>
  );
  const habitsBody = (
    <>
      <div className="card daily-goal-card settings-row">
        <div className="cardhead">
          <div>
            <div className="eyebrow">All activity types</div>
            <h2 className="section-title">Daily reading-time goal</h2>
            <p className="section-sub">
              Reading, audiobook and Read + Listen minutes count once each.
            </p>
          </div>
          {data.editable ? (
            <DailyGoalForm target={dailyTarget} />
          ) : (
            <span className="status-pill">{dailyTarget} min/day</span>
          )}
        </div>
        <div className="goal-number">
          {formatTime(dailyGoal.todayMinutes)} <span>of {dailyTarget} min today</span>
        </div>
        <p className="tiny">
          {dailyGoal.metToday
            ? "Goal achieved today!"
            : `${dailyGoal.remainingMinutes} minutes remaining today`}
        </p>
        <div className="progress goal-progress">
          <div style={{ width: `${goalPercent}%` }} />
        </div>
        <div className="daily-goal-stats">
          <span>
            <strong>
              {periodGoal.daysMet} / {periodGoal.evaluatedDays}
            </strong>{" "}
            days met goal in selected period
          </span>
          <span>
            <strong>{dailyGoal.currentGoalStreak}</strong> goal streak days
          </span>
          <span>
            <strong>{dailyGoal.longestGoalStreak}</strong> longest goal streak
          </span>
        </div>
        <p className="tiny">
          Daily goal evaluation starts on your tracking start date (Settings). The goal ignores book
          and activity filters. Changing your target applies from today forward; earlier days keep
          theirs.
        </p>
      </div>
      <GoalVsActualChart ctx={ctx} />
      <div className="grid2 settings-row">
        <div className="card">
          <h2 className="section-title">Reading streaks</h2>
          <p className="section-sub">Consecutive days with a logged session</p>
          <div className="inline streak-row">
            <div>
              <div className="kpi-num">{streak.current}</div>
              <div className="kpi-label">Current streak</div>
            </div>
            <div>
              <div className="kpi-num">{streak.best}</div>
              <div className="kpi-label">Best streak</div>
            </div>
          </div>
        </div>
        <div className="card">
          <h2 className="section-title">Reading consistency</h2>
          <p className="section-sub">Daily minutes across all activity types · Past 12 weeks</p>
          <Heatmap ctx={ctx} />
        </div>
      </div>

      <HabitsSection ctx={ctx} />
      <div className="card settings-row">
        <h2 className="section-title">Activity by reading mode</h2>
        <p className="section-sub">
          Listening and combined sessions are labeled separately; combined minutes are counted once.
        </p>
        <div className="kpis">
          {SPEED_KEYS.map((k) => (
            <Kpi
              key={k}
              value={formatTime(
                sumOf(
                  entries.filter((s) => modeOf(s) === k),
                  "duration_minutes",
                ),
              )}
              label={MODE_TEXT[k]}
            />
          ))}
        </div>
      </div>
    </>
  );
  const paceBody = (
    <>
      <div className="kpis">
        <Kpi value={formatTime(minutes)} label="Reading time" />
        <Kpi value={pages.toLocaleString("en-US")} label={pagesLabel} />
        <Kpi value={periodBooks} label="Books read" />
        <Kpi value={activeDays} label="Active days" />
        <Kpi value={entries.length} label="Reading sessions" />
        <Kpi
          value={pageMinutes ? (totals.physical / (pageMinutes / 60)).toFixed(1) : "—"}
          label="Read pages / hour"
        />
        <Kpi value={totals.physical.toLocaleString("en-US")} label="Physical read pages" />
        {pageProgress.estimated > 0 && (
          <Kpi
            value={`~${pageProgress.estimated.toLocaleString("en-US")}`}
            label="Estimated pages (percentage logs)"
          />
        )}
        <Kpi
          value={totals.audioEquivalent.toLocaleString("en-US")}
          label="Audiobook page-equivalents"
        />
      </div>
      <SpeedPanel ctx={ctx} />
      <BookDaysCard
        ctx={ctx}
        showAll={showAllBookDays}
        onToggle={() => setShowAllBookDays((v) => !v)}
      />
      <p className="tiny settings-row">
        Read pages an hour leaves out audiobook-only sessions and never uses estimates.
      </p>
    </>
  );
  const booksBody = (
    <>
      <div className="grid2 settings-row">
        <div className="card">
          <h2 className="section-title">Most-read books</h2>
          <p className="section-sub">Ranked by reading time in the selected period</p>
          {top.length ? (
            top.slice(0, 6).map((x) => (
              <div key={x.b.id} className="rank-row">
                <div className="rank-top">
                  <strong>{x.b.title}</strong>
                  <span>{formatTime(x.minutes)}</span>
                </div>
                <div className="bar-track">
                  <div
                    className="bar-fill"
                    style={{
                      width: `${(x.minutes / rankMax) * 100}%`,
                      background: colors.get(String(x.b.id)),
                    }}
                  />
                </div>
                <div className="tiny">
                  {x.sessions} sessions · {x.readingDays} reading days
                </div>
              </div>
            ))
          ) : (
            <p className="text-sm muted">No reading logged in this period.</p>
          )}
        </div>
        <div className="card">
          <h2 className="section-title">Personal rating distribution</h2>
          <p className="section-sub">
            Quarter-star precision · {rated.length} rated books · select a rating to see its books
          </p>
          {[...ratings]
            .sort((a, b) => a[0] - b[0])
            .map(([rating, count]) => (
              <button
                key={rating}
                type="button"
                className="rate-row insight-drill-row"
                aria-label={`Show ${count} books rated ${rating.toFixed(2)} stars`}
                onClick={() =>
                  setDrill({
                    kind: "rating",
                    value: String(rating),
                    label: `Books rated ${rating.toFixed(2)} stars`,
                  })
                }
              >
                <Rating value={rating} />
                <div className="bar-track">
                  <div
                    className="bar-fill"
                    style={{ width: `${(count / rateMax) * 100}%`, background: "#e3a857" }}
                  />
                </div>
                <span>{count}</span>
              </button>
            ))}
          <div className="cardline" />
          <p className="text-sm">
            {data.books.filter((b) => b.favorite).length} Favorites ·{" "}
            {rated.length
              ? (rated.reduce((a, b) => a + Number(b.rating), 0) / rated.length).toFixed(2)
              : "—"}{" "}
            average rating
          </p>
        </div>
      </div>

      <div className="card goal settings-row">
        <div className="cardhead">
          <div>
            <div className="eyebrow">{year} reading challenge</div>
            <h2 className="section-title">Annual reading goal</h2>
            <p className="section-sub">
              Distinct books finished in the selected year, including imported completions.
            </p>
          </div>
          {data.editable ? (
            <AnnualGoal year={year} thisYear={thisYear} target={goal} />
          ) : (
            goal && <span className="status-pill">{goal} books target</span>
          )}
        </div>
        <div className="goal-number">
          {complete.length} <span>{goal ? `of ${goal} books completed` : "books completed"}</span>
        </div>
        {goal != null && pct != null && (
          <>
            <div className="progress goal-progress">
              <div style={{ width: `${Math.min(100, pct)}%` }} />
            </div>
            <div className="inline goal-remaining">
              <span>{Math.max(0, goal - complete.length)} books remaining</span>
              <strong>{pct}% complete</strong>
            </div>
          </>
        )}
        {complete.length ? (
          <details className="book-fold">
            <summary>Books finished in {year}</summary>
            <div className="inline form-footer">
              {complete.map((b) => {
                const pass = readingPasses(b).find(
                  (x) =>
                    x.status === "finished" &&
                    Number(x.finished_year || x.finished_on?.slice(0, 4)) === year,
                );
                return (
                  <span key={b.id} className="status-pill finished">
                    {b.title} ·{" "}
                    {pass?.finished_on ? shortDate(pass.finished_on) : `${year} (year only)`}
                  </span>
                );
              })}
            </div>
          </details>
        ) : (
          <p className="tiny">
            Finished books with a completion year or date count even if imported before tracking
            began.
          </p>
        )}
      </div>

      <LibrarySection ctx={ctx} />
      <p className="tiny settings-row">
        Pages progressed includes physical-reading pages and audiobook-only print-edition
        page-equivalents, labeled separately, plus estimated pages from percentage logs when there
        are any.
      </p>
    </>
  );
  // A friend's room shows every section on one page, without the section links.
  const body =
    section === "friend" ? (
      <>
        {overviewBody}
        {habitsBody}
        {paceBody}
        {booksBody}
      </>
    ) : section === "overview" ? (
      overviewBody
    ) : section === "habits" ? (
      habitsBody
    ) : section === "pace" ? (
      paceBody
    ) : (
      booksBody
    );

  return (
    <>
      {section === "friend" ? filtersBlock : header}
      {body}
      {drillModal}
    </>
  );
}
