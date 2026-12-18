"use client";

import Link from "next/link";

import type { ReadingPlan } from "@/data/reading-plans";
import { useActionForm } from "@/hooks/useActionForm";
import { ACTIVITY_LABELS, formatDate } from "@/lib/book-display";
import type { PaceForecast } from "@/lib/reading-plan";

import { savePlan, type PlanActionState } from "./plan-actions";

/** When you'll likely finish at your own pace, and what a finish-by date takes. */
export function PacePlanner({
  bookId,
  plan,
  forecast,
  today,
}: {
  bookId: string;
  plan: ReadingPlan;
  forecast: PaceForecast | null;
  today: string;
}) {
  const save = useActionForm<PlanActionState>(savePlan, {});
  return (
    <section className="card pace-planner">
      <h3 className="small-title">Reading pace planner</h3>
      {forecast ? (
        <>
          <p>
            At {plan.minutesPerDay} minutes a day, you&apos;ll likely finish{" "}
            {forecast.earliest === forecast.latest ? (
              <strong>on {formatDate(forecast.earliest)}</strong>
            ) : (
              <strong>
                between {formatDate(forecast.earliest)} and {formatDate(forecast.latest)}
              </strong>
            )}
            .
          </p>
          {plan.finishBy &&
            (forecast.perDay ? (
              <p>
                To finish by {formatDate(plan.finishBy)}: about{" "}
                <strong>
                  {forecast.perDay.minutes} min and {forecast.perDay.pages} pages a day
                </strong>
                .
              </p>
            ) : (
              <p className="tiny">Your finish-by date has passed.</p>
            ))}
          <p className="tiny">
            {forecast.remainingPages} pages left · your recent pace is about {forecast.pagesPerHour}{" "}
            pages an hour, from {forecast.measuredSessions} sessions.
          </p>
        </>
      ) : (
        <p className="tiny">
          A forecast needs three sessions logged with an ending page on different days, in this
          read-through, edition and activity type, plus the book&apos;s page count and current page.{" "}
          <Link href={`/log?book=${bookId}`}>Log reading for this book</Link>
        </p>
      )}
      <form onSubmit={save.onSubmit} className="toolbar plan-form">
        <input type="hidden" name="bookId" value={bookId} />
        <input type="hidden" name="today" value={today} />
        <label>
          Minutes a day{" "}
          <input
            className="input"
            type="number"
            name="minutes"
            min={1}
            max={1440}
            defaultValue={plan.minutesPerDay}
            required
          />
        </label>
        <label>
          Finish by (optional){" "}
          <input
            className="input"
            type="date"
            name="finishBy"
            min={today}
            defaultValue={plan.finishBy ?? ""}
          />
        </label>
        <label>
          Pace from{" "}
          <select className="select" name="mode" defaultValue={plan.activityMode}>
            {Object.entries(ACTIVITY_LABELS).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button className="btn sm primary" type="submit" disabled={save.pending}>
          {save.pending ? "Saving…" : "Save plan"}
        </button>
      </form>
      {save.state.error && (
        <p className="notice error" role="alert">
          {save.state.error}
        </p>
      )}
      {save.state.message && (
        <p className="notice" role="status">
          {save.state.message}
        </p>
      )}
    </section>
  );
}
