import Link from "next/link";
import { requireUser } from "@/utils/supabase/server";
import { changeCommunity } from "./actions";
import { ChallengeCreateForm } from "./ChallengeCreateForm";

const METRICS = {
  minutes: { label: "Reading time", unit: "min", icon: "◷", description: "Total reading minutes" },
  books: { label: "Books finished", unit: "books", icon: "▤", description: "Dated completions" },
  goal_days: {
    label: "Goal days",
    unit: "days",
    icon: "✧",
    description: "Personal daily goal met",
  },
  progress_pages: {
    label: "Pages with estimates", unit: "pages", icon: "◈",
    description: "Measured + percentage-estimated progress; approximate",
  },
  tracked_pages: {
    label: "Measured pages",
    unit: "pages",
    icon: "◫",
    description: "Measured page progress only",
  },
  longest: {
    label: "Longest session",
    unit: "min",
    icon: "⌛",
    description: "One standout reading session",
  },
  busiest: {
    label: "Busiest reading day",
    unit: "min",
    icon: "☼",
    description: "Total minutes in one day",
  },
  night: { label: "Night owl", unit: "%", icon: "☾", description: "Late-night reading share" },
  weekend: { label: "Weekend reader", unit: "%", icon: "✦", description: "Weekend reading share" },
} as const;

type Competition = {
  id: string;
  creator_id: string;
  invitee_id: string | null;
  friend_name: string | null;
  label: string;
  metric: keyof typeof METRICS;
  first_day: string;
  last_day: string;
  cutoff: string;
  cutoff_elapsed: boolean;
  registration_open: boolean;
  state: "invited" | "open" | "closed" | "declined" | "cancelled";
  entries: { id: string; name: string; score: number | null }[];
};

function eventStatus(event: Competition, today: string) {
  if (event.state === "closed") return { className: "finished", label: "Final result" };
  if (event.state === "cancelled") return { className: "muted", label: "Cancelled" };
  if (event.state === "declined") return { className: "muted", label: "Declined" };
  if (event.state === "invited") return { className: "pending", label: "Invitation pending" };
  if (event.cutoff_elapsed) return { className: "pending", label: "Ready to finalize" };
  if (event.last_day < today) return { className: "pending", label: "Review period" };
  if (event.first_day > today) return { className: "upcoming", label: "Coming up" };
  return { className: "live", label: "In progress" };
}

const niceDate = (value: string) => {
  const d = new Date(`${value.slice(0, 10)}T12:00:00Z`);
  return Number.isNaN(d.getTime())
    ? value
    : d.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      });
};

function durationProgress(start: string, end: string, today: string): number {
  const a = Date.parse(`${start}T00:00:00Z`);
  const b = Date.parse(`${end}T00:00:00Z`);
  const n = Date.parse(`${today}T00:00:00Z`);
  return Number.isFinite(a) && Number.isFinite(b)
    ? Math.max(0, Math.min(100, ((n - a + 86400000) / (b - a + 86400000)) * 100))
    : 0;
}

export async function Competitions({
  group,
  admin,
  friend,
  error,
  returnTo,
}: {
  group?: string;
  admin?: boolean;
  friend?: string;
  error?: string;
  returnTo?: "challenges";
}) {
  const { supabase, claims } = await requireUser();
  const { data, error: loadError } = await supabase.rpc("my_reading_competitions", {
    p_group: group,
  });
  if (loadError)
    return (
      <p role="alert" className="notice error">
        Could not load challenges.
      </p>
    );
  // Canceled and declined invitations are removed from the user's active
  // challenges view, while their audit records remain in the database.
  const events = (Array.isArray(data) ? (data as unknown as Competition[]) : [])
    .filter(event => event.state !== "cancelled" && event.state !== "declined");
  const me = claims.sub;
  const today = new Date().toISOString().slice(0, 10);
  const active = events.filter(
    (e) => e.state === "open" && e.last_day >= today && e.first_day <= today,
  ).length;
  const ended = events.filter((e) => e.state === "closed").length;
  const invited = events.filter((e) => e.state === "invited").length;

  const command = (id: string, operation: string, name: string, primary = false) => (
    <form key={operation} action={changeCommunity}>
      <input type="hidden" name="operation" value={operation} />
      <input type="hidden" name="id" value={id} />
      {returnTo && <input type="hidden" name="return_to" value={returnTo} />}
      {group && <input type="hidden" name="group" value={group} />}
      <button className={`btn sm ${primary ? "primary" : ""}`}>{name}</button>
    </form>
  );

  return (
    <section
      className="community-competitions"
      id="community-challenges"
      aria-labelledby="community-competition-title"
    >
      <div className="community-section-heading">
        <div>
          <span className="community-kicker">Reading together</span>
          <h2 id="community-competition-title" className="community-title">
            {group ? "Challenges & awards" : "Your one-on-one challenges"}
          </h2>
          <p className="community-muted">A little friendly competition, at your own pace.</p>
        </div>
        <span className="community-section-mark" aria-hidden="true">
          ✧
        </span>
      </div>
      <div className="community-stats" aria-label="Challenge overview">
        <div className="community-stat">
          <strong>{events.length}</strong>
          <span>Total events</span>
        </div>
        <div className="community-stat">
          <strong>{active}</strong>
          <span>Happening now</span>
        </div>
        <div className="community-stat">
          <strong>{ended}</strong>
          <span>Completed</span>
        </div>
        <div className="community-stat">
          <strong>{invited}</strong>
          <span>Invitations</span>
        </div>
      </div>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {(admin || (!group && friend)) && (
        <ChallengeCreateForm group={group} friend={friend} today={today} returnTo={returnTo} />
      )}
      {!group && friend && (
        <details className="community-safety">
          <summary>Challenge invitation preferences</summary>
          <p className="community-muted">
            Blocking stops future challenges from this friend and cancels active invitations. It
            does not affect profile sharing.
          </p>
          <div className="community-actions">
            {command(friend, "block", "Block challenge invitations")}
            {command(friend, "unblock", "Unblock invitations")}
          </div>
        </details>
      )}
      {!events.length && (
        <div className="community-empty">
          <span className="community-empty-icon" aria-hidden="true">
            ✦
          </span>
          <h3>Your first reading adventure starts here.</h3>
          <p>
            {group
              ? "Create a challenge so members can compare reading sessions, minutes, or fun reading habits."
              : "Invite a friend to see your weekly, monthly, or custom-date progress side by side."}
          </p>
        </div>
      )}
      {events.length > 0 && (
        <div className="community-events">
          {events.map((event) => {
            const metric = METRICS[event.metric] ?? METRICS.minutes;
            const standings = event.entries
              .slice()
              .sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.name.localeCompare(b.name));
            const ranked = standings.filter(
              (entry) =>
                entry.score != null &&
                (entry.score > 0 || event.metric === "night" || event.metric === "weekend"),
            );
            const top = ranked[0]?.score ?? 0;
            const winners = ranked.filter((entry) => entry.score === top);
            const status = eventStatus(event, today);
            const enrolled = event.entries.some((entry) => entry.id === me);
            const percent = durationProgress(event.first_day, event.last_day, today);
            return (
              <article
                key={event.id}
                className={`community-event community-event-${status.className}`}
              >
                <div className="community-event-topline">
                  <span className="community-event-type">
                    <span aria-hidden="true">{metric.icon}</span> {metric.label}
                  </span>
                  <span className={`community-tag community-tag-${status.className}`}>
                    {status.label}
                  </span>
                </div>
                <h3 className="community-event-title">{event.label}</h3>
                {event.friend_name && (
                  <p className="community-event-versus">
                    You <span>vs.</span> {event.friend_name}
                  </p>
                )}
                <p className="community-event-dates">
                  <span aria-hidden="true">◷</span> {niceDate(event.first_day)} –{" "}
                  {niceDate(event.last_day)}
                </p>
                <div
                  className="community-event-progress"
                  role="img"
                  aria-label={`${Math.round(percent)}% of the event date range has elapsed`}
                >
                  <span style={{ width: `${percent}%` }} />
                </div>
                <div className="community-event-progress-label">
                  <span>Start</span>
                  <span>
                    {event.first_day > today
                      ? "Upcoming"
                      : event.last_day < today
                        ? "Period ended"
                        : "Reading now"}
                  </span>
                  <span>Finish</span>
                </div>
                {event.state === "closed" && (
                  <div className="community-result-banner">
                    <span aria-hidden="true">✦</span>
                    <div>
                      <span className="community-kicker">
                        {winners.length > 1 ? "Shared victory" : "Top reader"}
                      </span>
                      <strong>
                        {winners.length
                          ? winners.map((x) => x.name).join(" & ")
                          : "No qualifying activity"}
                      </strong>
                    </div>
                  </div>
                )}
                {standings.length > 0 ? (
                  <div className="community-leaderboard">
                    <div className="community-leaderboard-head">
                      <span>Reader standings</span>
                      <span>{metric.unit === "%" ? "Share" : "Score"}</span>
                    </div>
                    {standings.map((entry, i) => (
                      <div className="community-leader-row" key={entry.id}>
                        <span className="community-rank">{i + 1}</span>
                        <span className="community-avatar" aria-hidden="true">
                          {entry.name.slice(0, 1).toUpperCase()}
                        </span>
                        <div className="community-leader-main">
                          <div className="community-leader-label">
                            <strong>
                              {entry.name}
                              {entry.id === me && <span className="community-you"> · You</span>}
                            </strong>
                            <span>
                              {entry.score == null
                                ? "Not yet scored"
                                : `${entry.score.toLocaleString()}${metric.unit === "%" ? "%" : ` ${metric.unit}`}`}
                            </span>
                          </div>
                          <div className="community-score-track">
                            <span
                              style={{
                                width: `${entry.score == null || top <= 0 ? 0 : Math.min(100, (100 * Math.max(0, entry.score)) / top)}%`,
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="community-muted community-event-noentries">
                    {event.state === "invited"
                      ? "Waiting for your friend to accept the invitation."
                      : "No readers have opted in yet. Be the first!"}
                  </p>
                )}
                {event.state === "open" && !event.cutoff_elapsed && (
                  <p className="community-event-note">
                    Scores are provisional until {niceDate(event.cutoff.slice(0, 10))} (UTC).
                  </p>
                )}
                <div className="community-actions community-event-actions">
                  <Link className="btn sm primary" href={`/challenges/${event.id}${group ? `?group=${group}` : ""}`}>
                    {group ? "Open event room" : "Open head-to-head"} ↗
                  </Link>
                  {event.state === "invited" &&
                    event.invitee_id === me &&
                    event.registration_open &&
                    command(event.id, "accept", "Accept invitation", true)}
                  {event.state === "invited" &&
                    event.invitee_id === me &&
                    event.registration_open &&
                    command(event.id, "decline", "Decline")}
                  {group &&
                    event.state === "open" &&
                    !enrolled &&
                    event.registration_open &&
                    command(event.id, "join", "Join this event", true)}
                  {group &&
                    event.state === "open" &&
                    enrolled &&
                    !event.cutoff_elapsed &&
                    command(event.id, "leave", "Opt out")}
                  {event.state === "open" &&
                    event.cutoff_elapsed &&
                    command(event.id, "finalize", "Finalize results", true)}
                  {(!group || admin) &&
                    !event.cutoff_elapsed &&
                    ["open", "invited"].includes(event.state) &&
                    command(event.id, "cancel", "Cancel event")}
                </div>
              </article>
            );
          })}
        </div>
      )}
      <p className="community-footnote">
        Scores use qualifying reading logs or dated completions—not private notes or book titles.
        Times are scored by UTC calendar date. Backdated events use recorded historical activity;
        late-created logs count only until the event cutoff.
      </p>
    </section>
  );
}
