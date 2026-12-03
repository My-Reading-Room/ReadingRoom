import Link from "next/link";
import type { Metadata } from "next";
import { requireUser } from "@/utils/supabase/server";
import { changeCommunity } from "../../groups/actions";
import { challengeConversationAction } from "../../groups/hub-actions";
import { addDays } from "@/lib/insights-period";

export const metadata: Metadata = { title: "Reading challenge matchup" };
type Competitor = { id: string; name: string; score: number | null };
type Event = { id: string; creator_id: string; invitee_id: string | null; label: string; metric: string; first_day: string; last_day: string; cutoff: string; state: string; entries: Competitor[]; friend_name: string | null };
type TimelinePoint = { id: string; name: string; date: string; value: number };
type Message = { id: string; author_id: string; author: string; kind: string; body: string; created_at: string };
const metrics: Record<string,string> = {minutes:"Reading minutes",books:"Books completed",goal_days:"Daily goals met",tracked_pages:"Measured pages",progress_pages:"Progress pages (approx.)",longest:"Longest session (minutes)",busiest:"Busiest day (minutes)",night:"Night owl (%)",weekend:"Weekend reader (%)"};
const palette = ["#47785b", "#bc9153", "#537c9f", "#8e7caf", "#987d62", "#5c9b8b"];
const dateNice = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { month:"short", day:"numeric", year:"numeric", timeZone:"UTC" });
function Timeline({ points, entries, unit }: { points: TimelinePoint[]; entries: Competitor[]; unit: string }) {
  const dates = [...new Set(points.map((p)=>p.date))].sort();
  if (dates.length < 2 || !entries.length) return <p className="community-muted">A daily score trend will appear here once enough qualifying days are logged. Some award metrics only support final totals.</p>;
  const players = [...entries].sort((a,b)=>(b.score??0)-(a.score??0)).slice(0,6);
  const totals = players.map((person)=>{
    let running=0;
    return {person, values:dates.map((date)=>{running += points.filter((p)=>p.id===person.id && p.date===date).reduce((n,p)=>n+Number(p.value),0);return running;})};
  });
  const max = Math.max(1,...totals.flatMap((t)=>t.values));
  return <div className="community-timeline"><svg viewBox="0 0 700 220" preserveAspectRatio="none" role="img" aria-label={`Cumulative ${unit} by day for challenge participants`}>
    {[0,1,2,3,4].map((i)=><line key={i} x1="25" x2="685" y1={15+i*47} y2={15+i*47} stroke="#dfe6dc" strokeWidth="1" />)}
    {totals.map((line,index)=><polyline key={line.person.id} fill="none" stroke={palette[index]} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" points={line.values.map((v,i)=>`${25+(i/Math.max(1,dates.length-1))*660},${198-(v/max)*175}`).join(" ")} />)}
  </svg><div className="community-timeline-labels"><span>{dateNice(dates[0])}</span><span>{dateNice(dates.at(-1)!)}</span></div><div className="community-timeline-legend">{totals.map((line,index)=><span key={line.person.id}><i style={{background:palette[index]}} />{line.person.name}</span>)}</div></div>;
}
export default async function ChallengePage({params,searchParams}: PageProps<"/challenges/[id]">) {
  const id = (await params).id;
  const groupParam = (await searchParams).group;
  const group = typeof groupParam === "string" && /^[a-f\d-]{36}$/i.test(groupParam) ? groupParam : undefined;
  const {supabase,claims} = await requireUser();
  const [all,timeline,chat] = await Promise.all([
    supabase.rpc("my_reading_competitions",{p_group:group}),
    supabase.rpc("my_competition_timeline",{p_event:id}),
    supabase.rpc("my_competition_conversation",{p_event:id}),
  ]);
  const events = Array.isArray(all.data) ? all.data as unknown as Event[] : [];
  const event = events.find((row)=>row.id===id);
  if (!event) return <div className="community-page"><Link href={group?`/groups?group=${group}`:"/challenges"} className="back-link">← Back to challenges</Link><div className="community-empty"><h1>Challenge unavailable</h1><p>Only current group members and invited friends can view this matchup.</p></div></div>;
  const entries = (event.entries || []).slice().sort((a,b)=>(b.score??-1)-(a.score??-1));
  const leading = entries.filter((e)=>e.score != null && e.score>0 && e.score===entries[0]?.score);
  const isFinal = event.state==="closed";
  const myFriend = event.creator_id===claims.sub ? event.invitee_id : event.creator_id;
  const points: TimelinePoint[] = Array.isArray(timeline.data) ? timeline.data as unknown as TimelinePoint[] : [];
  const messages: Message[] = Array.isArray(chat.data) ? chat.data as unknown as Message[] : [];
  const today = new Date().toISOString().slice(0,10);
  const lead = entries.length===2 && entries[0].score != null && entries[1].score != null ? entries[0].score - entries[1].score : null;
  const back = group ? `/groups?group=${group}#community-challenges` : "/challenges";
  const rivalry = !group && event.invitee_id ? events.filter((candidate) =>
    candidate.state === "closed" && candidate.invitee_id &&
    [candidate.creator_id, candidate.invitee_id].sort().join(":") ===
      [event.creator_id, event.invitee_id].sort().join(":")) : [];
  const record = rivalry.reduce((counts, candidate) => {
    const scores = (candidate.entries || []).filter((entry) => entry.score != null && entry.score > 0);
    const top = Math.max(0, ...scores.map((entry) => Number(entry.score)));
    const victors = scores.filter((entry) => entry.score === top);
    if (victors.length > 1) counts.ties++;
    else if (victors.length === 1) {
      if (victors[0].id === claims.sub) counts.wins++;
      else counts.losses++;
    }
    return counts;
  }, { wins: 0, losses: 0, ties: 0 });
  return <main className="community-page community-matchup">
    <Link className="back-link" href={back}>← Back to {group ? "group" : "all"} challenges</Link>
    <section className="community-matchup-hero"><div className="community-kicker">✦ {isFinal ? "The final chapter" : "A friendly rivalry"}</div><h1>{event.label}</h1><p>{dateNice(event.first_day)} – {dateNice(event.last_day)} · {metrics[event.metric] || event.metric}</p>
      <div className="community-matchup-people">
        {entries.length ? entries.slice(0,4).map((person,index)=><div className="community-matchup-person" key={person.id}><span className="community-avatar community-avatar-large" style={{background:palette[index]}}>{person.name.slice(0,1).toUpperCase()}</span><strong>{person.name}{person.id===claims.sub ? " · You" : ""}</strong><b>{person.score == null ? "—" : person.score.toLocaleString()}</b><small>{metrics[event.metric] || event.metric}</small></div>) : <p>Waiting for participants to join.</p>}
      </div>
      <div className="community-matchup-summary">{isFinal ? leading.length===1 ? `🏆 ${leading[0].name} wins!` : leading.length>1 ? "A shared victory!" : "No qualifying activity recorded" : lead!=null && lead>0 ? `${entries[0].name} leads by ${lead.toLocaleString()}` : "The competition is still taking shape"}</div>
    </section>
    {!group && <section className="community-rivalry-story" aria-label="Rivalry record">
      <div><span className="community-kicker">The ongoing story</span><h2>Your rivalry record</h2><p>Only finalized challenges with a qualifying winner count toward the record.</p></div>
      <div className="community-rivalry-numbers"><span><strong>{record.wins}</strong> wins</span><span><strong>{record.losses}</strong> losses</span><span><strong>{record.ties}</strong> ties</span></div>
    </section>}
    <div className="community-matchup-layout">
      <section className="card community-match-panel"><div className="community-kicker">The race so far</div><h2>Daily progress</h2><p className="community-muted">Cumulative qualifying {metrics[event.metric] || "scores"} over the event. Only people with access to this challenge can view the qualifying daily totals.</p><Timeline points={points} entries={entries} unit={metrics[event.metric]||"score"}/></section>
      <section className="card community-match-panel"><div className="community-kicker">When the pages settle</div><h2>Standings</h2><div className="community-match-standings">{entries.map((person,index)=><div key={person.id}><div className="community-leader-label"><strong>{index+1}. {person.name}</strong><span>{person.score == null ? "Pending" : person.score.toLocaleString()}</span></div><div className="community-score-track"><span style={{width:`${person.score==null || !entries[0]?.score ? 0 : Math.max(0,Math.min(100,person.score/entries[0].score*100))}%`,background:palette[index%palette.length]}} /></div></div>)}</div><p className="community-muted">{isFinal ? "Finalized scores are saved." : "Scores are provisional until the event is finalized."}</p>
        {isFinal && !group && myFriend && <form action={changeCommunity} className="community-rematch-form"><input type="hidden" name="operation" value="create"/><input type="hidden" name="return_to" value="challenges"/><input type="hidden" name="friend" value={myFriend}/><input type="hidden" name="label" value={`${event.label.slice(0,75)} · Rematch`}/><input type="hidden" name="metric" value={event.metric}/><input type="hidden" name="first_day" value={today}/><input type="hidden" name="last_day" value={addDays(today,6)}/><button className="btn primary">✦ Invite a rematch</button></form>}
      </section>
    </div>
    <section className="card community-match-conversation" id="match-conversation"><div className="community-section-heading"><div><span className="community-kicker">The friendly chatter</span><h2 className="community-title">Cheer each other on</h2></div><span className="community-section-figure">{messages.length} messages</span></div>
      {chat.error && <p className="community-muted">Apply the club and matchup migration to enable conversations.</p>}
      <div className="community-match-cheers">{["👏","🔥","📚","🏆","💚"].map((emoji)=><form action={challengeConversationAction} key={emoji}><input type="hidden" name="event" value={id}/>{group && <input type="hidden" name="group" value={group}/>}<input type="hidden" name="operation" value="cheer"/><input type="hidden" name="body" value={emoji}/><button className="btn" aria-label={`Send ${emoji} cheer`} title="Send a cheer">{emoji}</button></form>)}</div>
      <div className="community-match-messages">{messages.length ? messages.map((message)=><div className="community-match-message" key={message.id}><span className="community-avatar" aria-hidden="true">{message.author.slice(0,1).toUpperCase()}</span><div><strong>{message.author}</strong><small> · {new Date(message.created_at).toLocaleString("en-US",{month:"short",day:"numeric",timeZone:"UTC"})}</small><p>{message.body}</p></div></div>) : <p className="community-muted">Start the conversation with a friendly cheer or message.</p>}</div>
      <form action={challengeConversationAction} className="community-match-message-form"><input type="hidden" name="event" value={id}/>{group && <input type="hidden" name="group" value={group}/>}<input type="hidden" name="operation" value="comment"/><label className="formfield">Write a message<input className="input" name="body" maxLength={500} required placeholder="One more chapter?" /></label><button className="btn primary">Send message →</button></form>
    </section>
  </main>;
}
