import { requireUser } from "@/utils/supabase/server";
import { groupHubAction } from "./hub-actions";

type Nomination = {
  id: string;
  title: string;
  author: string;
  by: string;
  votes: number;
  mine: boolean;
};
type Reply = { id: string; author_id: string; author: string; body: string; created_at: string };
type Post = {
  id: string;
  title: string;
  body: string;
  category: string;
  spoiler: boolean;
  author_id: string;
  author: string;
  created_at: string;
  reactions: { emoji: string; mine: boolean }[];
  replies: Reply[];
};
type GroupHubData = {
  month: string;
  selected_id: string | null;
  nominations: Nomination[];
  posts: Post[];
};
const REACTIONS = [
  ["heart", "♥", "Love"],
  ["fire", "✦", "Exciting"],
  ["book", "▤", "Good read"],
  ["idea", "✧", "Thoughtful"],
] as const;
const CATEGORIES = [
  ["general", "General"],
  ["book-club", "Book Club"],
  ["recommendation", "Recommendation"],
  ["spoilers", "Spoilers"],
  ["announcement", "Announcement"],
] as const;
const prettyDate = (value: string) =>
  new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const prettyMonth = (value: string) =>
  new Date(`${value}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

export async function GroupHub({
  groupId,
  owner,
  userId,
  month,
}: {
  groupId: string;
  owner: boolean;
  userId: string;
  month: string;
}) {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("my_book_group_hub", {
    p_group: groupId,
    p_month: `${month}-01`,
  });
  if (error || !data || typeof data !== "object" || Array.isArray(data)) {
    return (
      <section className="community-hub-error notice warn" role="alert">
        Group discussions and Book of the Month require the new group-club database migration.
        Your existing challenges remain available below.
      </section>
    );
  }
  const hub = data as unknown as GroupHubData;
  const nominations = hub.nominations || [];
  const posts = hub.posts || [];
  const selected = nominations.find((n) => n.id === hub.selected_id);
  const castVotes = nominations.reduce((sum, n) => sum + Number(n.votes || 0), 0);
  const myVote = nominations.some((n) => n.mine);
  const hidden = { group: groupId, month };
  const hiddenFields = (
    <>
      <input type="hidden" name="group" value={hidden.group} />
      <input type="hidden" name="month" value={hidden.month} />
    </>
  );
  return (
    <>
      <nav className="community-microsite-nav" aria-label="Group microsite sections">
        <a href="#group-club">▤ Book of the Month</a>
        <a href="#group-discussions">☷ Discussions</a>
        <a href="#community-challenges">✦ Challenges</a>
        <a href="#group-trophies">♜ Trophy shelf</a>
        <a href="#community-members-title">◉ Members</a>
      </nav>
      <section className="community-club-section" id="group-club" aria-labelledby="group-club-title">
        <div className="community-section-heading">
          <div>
            <span className="community-kicker">A shared story, one month at a time</span>
            <h2 id="group-club-title" className="community-title">Book of the Month</h2>
            <p className="community-muted">Nominate books, vote together, and follow the conversation.</p>
          </div>
          <form className="community-month-picker" method="get" action="/groups">
            <input type="hidden" name="group" value={groupId} />
            <label>
              Club month
              <input className="input" type="month" name="month" defaultValue={month} required />
            </label>
            <button className="btn sm" type="submit">View</button>
          </form>
        </div>
        <div className="community-club-overview">
          <div className="community-club-cover" aria-hidden="true">
            <span className="community-kicker">The reading circle presents</span>
            <strong>{selected?.title || "THE NEXT GREAT READ"}</strong>
            <span>{selected?.author || prettyMonth(`${month}-01`)}</span>
            <small>✦ ✦ ✦</small>
          </div>
          <div className="community-club-overview-copy">
            <span className="community-kicker">{prettyMonth(`${month}-01`)}</span>
            <h3>{selected ? "The votes are in." : "What should we read together?"}</h3>
            <p>{selected
              ? `${selected.title}${selected.author ? ` by ${selected.author}` : ""} is this month’s group selection. Start a Book Club thread to share your first impressions or reading milestones.`
              : nominations.length
                ? "Cast your vote below. Your group host can confirm the selection when everyone is ready."
                : "Suggest a book you would love to explore with the group. Everyone gets a voice."}</p>
            <div className="community-club-facts">
              <span><strong>{nominations.length}</strong> nominations</span>
              <span><strong>{castVotes}</strong> votes</span>
              <span><strong>{posts.filter((p) => p.category === "book-club").length}</strong> club discussions</span>
            </div>
          </div>
        </div>
        <div className="community-book-vote-grid">
          {nominations.map((nomination, index) => (
            <article className={`community-nomination ${nomination.id === hub.selected_id ? "selected" : ""}`} key={nomination.id}>
              <div className="community-nomination-top"><span>Selection {String(index+1).padStart(2,"0")}</span><span>{nomination.votes} {nomination.votes === 1 ? "vote" : "votes"}</span></div>
              <div className="community-nomination-body"><span className="community-nomination-mark">▤</span><div><h3>{nomination.title}</h3><p>{nomination.author || "Author not provided"}</p><small>Nominated by {nomination.by}</small></div></div>
              <div className="community-nomination-votes"><span style={{width:`${castVotes ? Math.round((nomination.votes/castVotes)*100) : 0}%`}} /></div>
              {nomination.id === hub.selected_id ? (
                <span className="community-tag community-tag-finished">✦ Group selection</span>
              ) : !hub.selected_id && (
                <div className="community-actions">
                  <form action={groupHubAction}>{hiddenFields}<input type="hidden" name="operation" value="vote"/><input type="hidden" name="nomination_id" value={nomination.id}/><button className={`btn sm ${nomination.mine ? "primary" : ""}`} disabled={nomination.mine}>{nomination.mine ? "Your vote ✓" : "Vote for this"}</button></form>
                  {owner && castVotes > 0 && <form action={groupHubAction}>{hiddenFields}<input type="hidden" name="operation" value="select"/><input type="hidden" name="nomination_id" value={nomination.id}/><button className="btn sm">Confirm pick</button></form>}
                </div>
              )}
            </article>
          ))}
          {!hub.selected_id && (
            <form action={groupHubAction} className="community-nomination-new">
              {hiddenFields}<input type="hidden" name="operation" value="nominate" />
              <span className="community-nomination-mark">＋</span>
              <h3>Nominate a book</h3>
              <p>Up to three suggestions per person each month.</p>
              <label className="formfield">Title<input className="input" name="title" maxLength={300} required placeholder="Your next favorite book" /></label>
              <label className="formfield">Author (optional)<input className="input" name="author" maxLength={200} placeholder="Author name" /></label>
              <button className="btn primary" type="submit">Add nomination</button>
            </form>
          )}
        </div>
        {myVote && !hub.selected_id && <form action={groupHubAction} className="community-cancel-vote">{hiddenFields}<input type="hidden" name="operation" value="unvote"/><button className="btn sm">Withdraw my vote</button></form>}
      </section>
      <section className="community-discussion-section" id="group-discussions" aria-labelledby="group-discussion-title">
        <div className="community-section-heading">
          <div><span className="community-kicker">Between the chapters</span><h2 className="community-title" id="group-discussion-title">The discussion room</h2><p className="community-muted">Thoughts, discoveries, book recommendations and spoiler-safe conversations.</p></div>
          <span className="community-section-figure">{posts.length} threads</span>
        </div>
        <details className="community-discussion-composer" open={!posts.length}>
          <summary>＋ Start a conversation</summary>
          <form action={groupHubAction} className="community-discussion-form">
            {hiddenFields}<input type="hidden" name="operation" value="post" />
            <label className="formfield">What’s on your mind?<input className="input" name="title" maxLength={160} minLength={3} required placeholder="A question for the group, or a new recommendation…" /></label>
            <label className="formfield">Category<select className="select" name="category" defaultValue="general">{CATEGORIES.map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
            <label className="formfield">Your message<textarea className="input" name="body" rows={4} maxLength={5000} required placeholder="Share your thoughts. Everyone in this private group can read your post." /></label>
            <label className="inline"><input type="checkbox" name="spoiler" /> Contains spoilers — hide until revealed</label>
            <button className="btn primary" type="submit">Publish to group</button>
          </form>
        </details>
        {!posts.length && <div className="community-empty"><span aria-hidden="true" className="community-empty-icon">✧</span><h3>A good conversation starts with a question.</h3><p>Ask what everyone is reading, nominate a shared book, or post your first thoughts here.</p></div>}
        <div className="community-thread-list">
          {posts.map((post) => (
            <article key={post.id} className="community-thread">
              <div className="community-thread-meta"><span className="community-avatar" aria-hidden="true">{post.author.slice(0,1).toUpperCase()}</span><div><strong>{post.author}</strong><span> · {prettyDate(post.created_at)}</span></div><span className="community-thread-category">{CATEGORIES.find(([id]) => id === post.category)?.[1] || "General"}</span></div>
              <h3>{post.spoiler ? "Spoiler-protected discussion" : post.title}</h3>
              {post.spoiler ? (
                <details className="community-spoiler"><summary>◈ Contains spoilers · Reveal discussion</summary><h4>{post.title}</h4><p>{post.body}</p></details>
              ) : <p className="community-thread-body">{post.body}</p>}
              <div className="community-thread-reactions">
                {REACTIONS.map(([key,glyph,label]) => <form action={groupHubAction} key={key}>{hiddenFields}<input type="hidden" name="operation" value="react"/><input type="hidden" name="post_id" value={post.id}/><input type="hidden" name="emoji" value={key}/><button className={`btn sm ${post.reactions.some((r)=>r.emoji===key && r.mine)?"community-reacted":""}`} title={label} aria-label={`React: ${label}`}>{glyph} {post.reactions.filter((r)=>r.emoji===key).length || ""}</button></form>)}
                {(post.author_id === userId || owner) && <form action={groupHubAction}>{hiddenFields}<input type="hidden" name="operation" value="delete_post"/><input type="hidden" name="post_id" value={post.id}/><button className="btn sm" title="Delete discussion">Delete</button></form>}
              </div>
              {post.replies.length > 0 && <details className="community-spoiler community-spoiler-replies" open={!post.spoiler}><summary>{post.spoiler ? `Reveal ${post.replies.length} spoiler replies` : `${post.replies.length} replies`}</summary><div className="community-replies">{post.replies.map((reply)=><div className="community-reply" key={reply.id}><span className="community-avatar" aria-hidden="true">{reply.author.slice(0,1).toUpperCase()}</span><div><strong>{reply.author}</strong><small> · {prettyDate(reply.created_at)}</small><p>{reply.body}</p></div>{(reply.author_id===userId || owner) && <form action={groupHubAction}>{hiddenFields}<input type="hidden" name="operation" value="delete_reply"/><input type="hidden" name="post_id" value={post.id}/><input type="hidden" name="reply_id" value={reply.id}/><button className="btn sm" aria-label="Delete reply">×</button></form>}</div>)}</div></details>}
              <form action={groupHubAction} className="community-reply-form">{hiddenFields}<input type="hidden" name="operation" value="reply"/><input type="hidden" name="post_id" value={post.id}/><input className="input" name="body" maxLength={2500} required placeholder="Write a reply…" aria-label={`Reply to ${post.title}`}/><button className="btn sm" type="submit">Reply →</button></form>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
