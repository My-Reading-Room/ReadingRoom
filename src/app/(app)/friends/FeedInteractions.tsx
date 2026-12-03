"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { FeedEventRef } from "@/lib/feed-interactions";
import { editFeedComment, toggleFeedReaction } from "./interaction-actions";

export type Reaction = { event_key: string; user_id: string; emoji: string };
export type Comment = { id: string; event_key: string; user_id: string; body: string; created_at: string; updated_at: string };
const EMOJI = ["❤️", "👍", "😂", "🎉", "🔥", "👏"];

export function FeedInteractions({ reference, reactions, comments, me, allowed }: {
  reference: FeedEventRef; reactions: Reaction[]; comments: Comment[]; me: string; allowed: boolean;
}) {
  const router = useRouter();
  const [busy, begin] = useTransition();
  const [error, setError] = useState("");
  const [body, setBody] = useState("");
  const [custom, setCustom] = useState("");
  const [editing, setEditing] = useState("");
  const [editBody, setEditBody] = useState("");
  if (!allowed) return null;
  const count = new Map<string, number>();
  for (const reaction of reactions) count.set(reaction.emoji, (count.get(reaction.emoji) ?? 0) + 1);
  const options = [...new Set([...EMOJI, ...count.keys()])];
  function doReaction(emoji: string) {
    setError(""); begin(async () => {
      const result = await toggleFeedReaction(reference, emoji);
      if (result.error) setError(result.error); else { setCustom(""); router.refresh(); }
    });
  }
  function doComment(op: "add" | "edit" | "delete", id = "") {
    setError(""); begin(async () => {
      const result = await editFeedComment(reference, op, op === "edit" ? editBody : body, id);
      if (result.error) setError(result.error);
      else { setBody(""); setEditing(""); router.refresh(); }
    });
  }
  return <section className="feed-interactions" aria-label="Reactions and comments on this reading activity">
    <div className="feed-emoji-row" role="group" aria-label="React with emoji">
      {options.map(emoji => <button key={emoji} type="button" className={`feed-emoji-btn ${reactions.some(r => r.emoji === emoji && r.user_id === me) ? "chosen" : ""}`}
        aria-pressed={reactions.some(r => r.emoji === emoji && r.user_id === me)} disabled={busy} onClick={() => doReaction(emoji)}>
        {emoji === "👍" ? "👍 Like" : emoji} <small>{count.get(emoji) ?? 0}</small>
      </button>)}
      <label className="feed-custom-emoji">Custom emoji
        <input value={custom} onChange={e => setCustom(e.target.value)} maxLength={16} placeholder="✨" aria-label="Custom emoji" className="input"/>
      </label>
      <button className="btn sm" type="button" disabled={busy || !custom.trim()} onClick={() => doReaction(custom)}>React</button>
    </div>
    {comments.length > 0 && <div className="feed-comment-list">
      {comments.map(c => <div className="feed-comment" key={c.id}>
        <span className="feed-comment-byline"><strong>{c.user_id === me ? "You" : "Reader"}</strong> <time dateTime={c.created_at}>{new Date(c.created_at).toLocaleString()}</time></span>
        {editing === c.id ? <form onSubmit={e => { e.preventDefault(); doComment("edit",c.id); }}>
          <textarea className="input" value={editBody} onChange={e => setEditBody(e.target.value)} maxLength={500} required aria-label="Edit comment"/>
          <button className="btn sm primary" disabled={busy}>Save edit</button><button type="button" className="btn sm" onClick={() => setEditing("")}>Cancel</button>
        </form> : <p>{c.body}</p>}
        {c.user_id === me && editing !== c.id && <div className="toolbar">
          <button type="button" className="btn sm" onClick={() => {setEditing(c.id);setEditBody(c.body);}}>Edit</button>
          <button type="button" className="btn sm" disabled={busy} onClick={() => {if (window.confirm("Delete this comment?")) doComment("delete",c.id);}}>Delete</button>
        </div>}
      </div>)}
    </div>}
    <form className="feed-comment-form" onSubmit={e => { e.preventDefault(); doComment("add"); }}>
      <label htmlFor={`feed-comment-${reference.eventKey}`}>Add a comment</label>
      <div className="toolbar"><input id={`feed-comment-${reference.eventKey}`} className="input" value={body} onChange={e => setBody(e.target.value)} maxLength={500} placeholder="Respond to this reading update" required/>
        <button className="btn sm primary" disabled={busy || !body.trim()}>{busy ? "Saving…" : "Post"}</button></div>
    </form>
    {error && <p role="alert" className="notice error">{error}</p>}
  </section>;
}
