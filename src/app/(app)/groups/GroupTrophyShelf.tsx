import Link from "next/link";
import { requireUser } from "@/utils/supabase/server";

type Entry = { id: string; name: string; score: number | null };
type Event = {
  id: string;
  label: string;
  metric: string;
  last_day: string;
  state: string;
  entries: Entry[];
};
const metricNames: Record<string, string> = {
  minutes: "Reading marathon",
  tracked_pages: "Page explorer",
  progress_pages: "Progress explorer",
  books: "Book finisher",
  goal_days: "Consistency star",
  longest: "Marathon session",
  busiest: "Busiest book day",
  night: "Night owl",
  weekend: "Weekend reader",
};

export async function GroupTrophyShelf({ groupId, month }: { groupId: string; month: string }) {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("my_reading_competitions", { p_group: groupId });
  const events: Event[] = !error && Array.isArray(data) ? (data as unknown as Event[]) : [];
  const awards = events
    .filter((event) => event.state === "closed" && Array.isArray(event.entries))
    .flatMap((event) => {
      const eligible = event.entries.filter((e) => e.score != null && e.score > 0);
      if (!eligible.length) return [];
      const score = Math.max(...eligible.map((e) => Number(e.score)));
      const winners = eligible.filter((e) => e.score === score);
      return [{
        id: event.id,
        name: event.label,
        category: metricNames[event.metric] || "Reading champion",
        date: event.last_day,
        winners,
        score,
      }];
    })
    .sort((a, b) => b.date.localeCompare(a.date));
  const year = Number(month.slice(0, 4));
  const monthly = awards.filter((award) => award.date.startsWith(month));
  const annual = awards.filter((award) => award.date.startsWith(String(year)));
  const wins = new Map<string, { name: string; count: number }>();
  annual.forEach((award) => award.winners.forEach((winner) => {
    const x = wins.get(winner.id) || { name: winner.name, count: 0 };
    x.count++;
    wins.set(winner.id, x);
  }));
  const leaders = [...wins.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return (
    <section className="community-trophies-section" id="group-trophies" aria-labelledby="group-trophies-title">
      <div className="community-section-heading">
        <div>
          <span className="community-kicker">The moments worth remembering</span>
          <h2 id="group-trophies-title" className="community-title">The Trophy Shelf</h2>
          <p className="community-muted">Real results from finalized, opted-in group challenges. No private books or logs are displayed.</p>
        </div>
        <span className="community-section-mark" aria-hidden="true">♛</span>
      </div>
      <div className="community-annual-story">
        <div className="community-annual-art" aria-hidden="true"><span>✦</span><strong>{year}</strong><small>THE YEAR OF STORIES</small></div>
        <div>
          <span className="community-kicker">Group challenge replay · {year}</span>
          <h3>Every page deserves a celebration.</h3>
          <div className="community-club-facts">
            <span><strong>{events.filter((event) => event.last_day.startsWith(String(year))).length}</strong> events</span>
            <span><strong>{annual.length}</strong> awarded challenges</span>
            <span><strong>{leaders.length}</strong> award winners</span>
          </div>
          <p>{leaders.length ? `${leaders[0].name} leads the trophy count with ${leaders[0].count} ${leaders[0].count === 1 ? "award" : "awards"} this year.` : "Finish the first group challenge to begin your shared highlight reel."}</p>
        </div>
      </div>
      <div className="community-month-replay" aria-label={`${month} group challenge recap`}>
        <div><span className="community-kicker">Reading circle scrapbook · {month}</span><h3>This month in the group</h3><p>{monthly.length ? "A look back at your group's friendly competition and the people who earned their place on the shelf." : "Once a challenge for this month is finalized, its champion will appear in this month's recap."}</p></div>
        <div className="community-month-replay-count"><strong>{monthly.length}</strong><small>challenge {monthly.length===1 ? "award" : "awards"}</small></div>
        {monthly.length>0 && <div className="community-month-replay-winners">{monthly.slice(0,4).map((award)=><Link href={`/challenges/${award.id}?group=${groupId}`} key={award.id}><span aria-hidden="true">✧</span><strong>{award.winners.map((x)=>x.name).join(" & ")}</strong><small>{award.category}</small></Link>)}</div>}
      </div>
      {awards.length ? <div className="community-award-grid">
        {awards.slice(0, 18).map((award,index) => (
          <Link href={`/challenges/${award.id}?group=${groupId}`} className="community-award" key={award.id}>
            <span className="community-award-medallion" aria-hidden="true">{["✦","♜","✧"][index%3]}</span>
            <div><span className="community-kicker">{award.category} · {award.date.slice(0,7)}</span><h3>{award.winners.map((x)=>x.name).join(" & ")}</h3><p>{award.name}</p><small>View match results →</small></div>
          </Link>
        ))}
      </div> : <div className="community-empty"><span className="community-empty-icon" aria-hidden="true">♛</span><h3>Your group’s story is just beginning.</h3><p>Finished challenges with a qualifying score will earn a trophy here. There are no fabricated winners.</p></div>}
      <p className="community-footnote">This recap uses confirmed group challenge outcomes only. Automatic personality awards drawn from personal reading logs, book-level group recaps and scheduled notifications would require separate opt-in functionality.</p>
    </section>
  );
}
