"use client";

import { useState } from "react";
import {
  competitionDateError,
  competitionDateRange,
  type CompetitionPreset,
} from "@/lib/competition-dates";
import { changeCommunity } from "./actions";

const METRICS = {
  minutes: ["Reading time", "Total logged minutes"],
  books: ["Books finished", "Dated completions"],
  goal_days: ["Goal days", "Days meeting personal minutes goals"],
  tracked_pages: ["Measured pages", "Exact pages only"],
  progress_pages: ["Pages with estimates", "Measured and percentage-estimated page equivalents"],
  longest: ["Longest session", "A personal best"],
  busiest: ["Busiest day", "Most minutes in a day"],
  night: ["Night owl", "Share of starts after 9 pm"],
  weekend: ["Weekend reader", "Share of weekend minutes"],
} as const;

export const CHALLENGE_METRICS = METRICS;

export function ChallengeCreateForm({
  group,
  friend,
  today,
  returnTo,
}: {
  group?: string;
  friend?: string;
  today: string;
  returnTo?: "challenges";
}) {
  const [preset, setPreset] = useState<CompetitionPreset | "custom">("this-week");
  const [dates, setDates] = useState(() => competitionDateRange("this-week", today));
  const error = competitionDateError(dates.first, dates.last, today);
  const isPast = dates.last < today;
  const currentlyRunning = dates.first <= today && dates.last >= today;
  const metricOptions = Object.entries(METRICS).filter(
    ([key]) => Boolean(group) || ["minutes", "books", "goal_days", "tracked_pages", "progress_pages"].includes(key),
  );

  return (
    <form className="community-create-event" action={changeCommunity}>
      <input type="hidden" name="operation" value="create" />
      {returnTo && <input type="hidden" name="return_to" value={returnTo} />}
      {group && <input type="hidden" name="group" value={group} />}
      {friend && <input type="hidden" name="friend" value={friend} />}
      <div className="community-form-heading">
        <div>
          <span className="community-kicker">Make reading more fun</span>
          <h3 className="community-subtitle">
            {group ? "Host a group challenge" : "Challenge a friend"}
          </h3>
          <p className="community-muted">
            Choose any start and end dates. Current and past reading activity can count.
          </p>
        </div>
        <span className="community-create-ornament" aria-hidden="true">
          ✦
        </span>
      </div>
      <div className="community-event-fields">
        <label className="formfield community-field-wide">
          <span className="community-label">Challenge name</span>
          <input
            className="input"
            name="label"
            maxLength={100}
            required
            placeholder={group ? "The November reading sprint" : "Just one more chapter"}
          />
        </label>
        <label className="formfield">
          <span className="community-label">What counts?</span>
          <select className="select" name="metric" defaultValue="minutes">
            {metricOptions.map(([key, labels]) => (
              <option key={key} value={key}>
                {labels[0]} · {labels[1]}
              </option>
            ))}
          </select>
        </label>
        <label className="formfield">
          <span className="community-label">Choose a period</span>
          <select
            className="select"
            value={preset}
            onChange={(e) => {
              const next = e.target.value as CompetitionPreset | "custom";
              setPreset(next);
              if (next !== "custom") setDates(competitionDateRange(next, today));
            }}
          >
            <option value="this-week">This week (includes today)</option>
            <option value="this-month">This month (includes today)</option>
            <option value="last-week">Last week</option>
            <option value="last-month">Last month</option>
            <option value="next-week">Next week</option>
            <option value="next-month">Next month</option>
            {group && <option value="this-year">This calendar year</option>}
            {group && <option value="next-year">Next calendar year</option>}
            <option value="custom">Custom dates — past or future</option>
          </select>
        </label>
        <label className="formfield">
          <span className="community-label">Starts on</span>
          <input
            className="input"
            name="first_day"
            type="date"
            value={dates.first}
            required
            onChange={(e) => {
              setPreset("custom");
              setDates((prev) => ({ ...prev, first: e.target.value }));
            }}
          />
        </label>
        <label className="formfield">
          <span className="community-label">Ends on (inclusive)</span>
          <input
            className="input"
            name="last_day"
            type="date"
            value={dates.last}
            required
            onChange={(e) => {
              setPreset("custom");
              setDates((prev) => ({ ...prev, last: e.target.value }));
            }}
          />
        </label>
      </div>
      <div className="community-form-bottom">
        <div className="community-period-note" role="status">
          <span aria-hidden="true">◷</span>
          {error ? (
            <span className="community-field-error">{error}</span>
          ) : isPast ? (
            <span>
              <strong>Retrospective event.</strong> Existing qualifying logs count. Participants
              have two days after creation to join and review scores.
            </span>
          ) : currentlyRunning ? (
            <span>
              <strong>Already underway.</strong> Reading logged from the selected start date counts,
              including today.
            </span>
          ) : (
            <span>
              <strong>Scheduled.</strong> Scores begin with the selected start date; dates use the
              UTC calendar.
            </span>
          )}
        </div>
        <button type="submit" className="btn primary" disabled={Boolean(error)}>
          {group ? "Create challenge" : "Send invitation"} <span aria-hidden="true">→</span>
        </button>
      </div>
    </form>
  );
}
