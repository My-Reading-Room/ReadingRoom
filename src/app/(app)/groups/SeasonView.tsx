import Link from "next/link";
import { notFound } from "next/navigation";

import { getChallengeBookChoices } from "@/data/challenges";
import type { GroupDetails } from "@/data/groups";
import { getSeasonData, getSeasons, type Season, type SeasonPick } from "@/data/seasons";
import { formatDate } from "@/lib/book-display";
import {
  addMonths,
  monthOf,
  seasonLastDay,
  seasonMonths,
  seasonName,
  seasonPhase,
  seasonStandings,
} from "@/lib/season";
import { localToday } from "@/utils/local-today";

import { PlayerPoints, SeasonBoard, SeasonRules } from "./SeasonBoard";
import { JoinSeasonButton, PickForm, SeasonExit, StartSeasonForm } from "./SeasonForms";

const monthName = (month: string) =>
  new Date(`${month}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "long" });

/**
 * A group's points race. Off until the owner starts a season; then members join
 * and see everyone's points. ?season= shows a past one, ?player= one reader's points.
 */
export async function SeasonView({
  group,
  me,
  seasonId,
  playerId,
  showAll,
}: {
  group: GroupDetails;
  me: string;
  seasonId?: string;
  playerId?: string;
  showAll: boolean;
}) {
  const [seasons, today] = await Promise.all([getSeasons(group.id), localToday()]);
  const isOwner = group.owner_id === me;
  const phaseOf = (s: Season) => seasonPhase(s, today);
  const isOpen = (s: Season) => !s.ended_on && ["running", "upcoming"].includes(phaseOf(s));
  // The running season first; then one about to start, or the last one played.
  const season = seasonId
    ? seasons.find((s) => s.id === seasonId)
    : (seasons.find((s) => isOpen(s) && phaseOf(s) === "running") ??
      seasons.find(isOpen) ??
      seasons[0]);
  if (seasonId && !season) notFound();

  const starter = isOwner && !seasons.some(isOpen) && !playerId && (
    <section className="season-section">
      <h2>{seasons.length ? "Start another season" : "Start a season"}</h2>
      <StartSeasonForm
        groupId={group.id}
        thisMonth={monthName(monthOf(today))}
        nextMonth={monthName(addMonths(monthOf(today), 1))}
      />
    </section>
  );
  if (!season)
    return (
      <div className="season">
        <p>
          A season is a friendly points race: read pages, listen, finish books and keep a streak
          going to climb the leaderboard.{" "}
          {isOwner ? "Start one and your group can join." : "The group's owner can start one."}
        </p>
        {starter}
        <SeasonRules />
      </div>
    );

  const data = await getSeasonData(season.id);
  if (!data) notFound();
  const playing = new Set(data.players);
  const standings = seasonStandings(
    group.members.filter((m) => playing.has(m.id)),
    data.entries,
    season,
    today,
  );
  const base = `/groups/${group.id}?view=leaderboard&season=${season.id}`;

  if (playerId) {
    const player = standings.find((s) => s.userId === playerId);
    if (!player) notFound();
    return (
      <div className="season">
        <Link href={base} className="back-link">
          ← Leaderboard
        </Link>
        <PlayerPoints
          player={player}
          isMe={player.userId === me}
          allHref={showAll ? null : `${base}&player=${player.userId}&all=1`}
        />
      </div>
    );
  }

  const phase = phaseOf(season);
  const last = seasonLastDay(season);
  const open = isOpen(season);
  const status =
    phase === "upcoming"
      ? `Starts ${formatDate(season.start_month)}.`
      : phase === "running" && !season.ended_on
        ? `Runs until ${formatDate(last)}.`
        : phase === "final"
          ? `Ended ${formatDate(last)}. Final results.`
          : `Ended ${formatDate(last)}. Late logs still count for a few days.`;
  const past = seasons.filter((s) => s.id !== season.id);

  return (
    <div className="season">
      <div>
        <h2>{seasonName(season)}</h2>
        <p className="season-note">{status}</p>
      </div>
      {open && !playing.has(me) && (
        <div className="season-join">
          <p>
            Everyone in this group will see your points and what they came from: book titles, pages,
            minutes and dates. Reading since {formatDate(season.start_month)} counts, except in
            months that have locked.
          </p>
          <JoinSeasonButton groupId={group.id} seasonId={season.id} />
        </div>
      )}
      {standings.length ? (
        <SeasonBoard standings={standings} viewerId={me} hrefFor={(id) => `${base}&player=${id}`} />
      ) : (
        <p>Nobody is playing yet.</p>
      )}
      <Picks
        season={season}
        picks={data.picks}
        groupId={group.id}
        today={today}
        canChoose={isOwner && open}
      />
      <SeasonRules />
      {open && (
        <SeasonExit
          groupId={group.id}
          seasonId={season.id}
          playing={playing.has(me)}
          isOwner={isOwner}
        />
      )}
      {starter}
      {past.length > 0 && (
        <section className="season-section">
          <h2>Other seasons</h2>
          <ul className="season-past">
            {past.map((s) => (
              <li key={s.id}>
                <Link
                  className="btn-link"
                  href={`/groups/${group.id}?view=leaderboard&season=${s.id}`}
                >
                  {seasonName(s)}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** Each month's group pick, and the owner's form for months still without a fixed one. */
async function Picks({
  season,
  picks,
  groupId,
  today,
  canChoose,
}: {
  season: Season;
  picks: SeasonPick[];
  groupId: string;
  today: string;
  canChoose: boolean;
}) {
  const now = monthOf(today);
  const pickOf = new Map(picks.map((p) => [p.month, p]));
  // This month only while it has no pick; later months can still change.
  const choosable = canChoose
    ? seasonMonths(season).filter((m) => m > now || (m === now && !pickOf.has(m)))
    : [];
  if (!picks.length && !choosable.length) return null;
  const books = choosable.length ? await getChallengeBookChoices() : [];
  return (
    <section className="season-section">
      <h2>Group pick</h2>
      {picks.length ? (
        <ul className="season-picks">
          {picks.map((p) => (
            <li key={p.month}>
              <strong>{monthName(p.month)}:</strong> {p.title}
              {p.author ? ` by ${p.author}` : ""}
            </li>
          ))}
        </ul>
      ) : (
        <p className="season-note">No pick yet.</p>
      )}
      {choosable.length > 0 && (
        <PickForm
          groupId={groupId}
          seasonId={season.id}
          months={choosable.map((month) => ({ month, label: monthName(month) }))}
          books={books}
        />
      )}
    </section>
  );
}
