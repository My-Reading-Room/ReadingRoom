"use client";

import { useOptimistic, useState, useTransition } from "react";

import { addComment, deleteComment, setLike } from "@/app/(app)/friends/social-actions";
import { Avatar } from "@/components/Avatar";
import { formatDate } from "@/lib/book-display";
import { COMMENT_MAX, type FeedSocial, type FeedTarget } from "@/lib/feed-social";
import { Icon } from "@/components/Icon";

/** Like button and comment thread under one feed item. */
export function FeedSocialBar({
  target,
  social,
  viewerId,
  ownItem,
}: {
  target: FeedTarget;
  social: FeedSocial;
  viewerId: string;
  /** The viewer owns the item, so they may delete anyone's comment on it. */
  ownItem: boolean;
}) {
  const liked = social.likes.some((l) => l.userId === viewerId);
  const [shownLiked, setShownLiked] = useOptimistic(liked);
  const [liking, startLiking] = useTransition();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [posting, startPosting] = useTransition();
  const [confirming, setConfirming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const likeCount = social.likes.length + (shownLiked === liked ? 0 : shownLiked ? 1 : -1);
  const likers = social.likes.map((l) => l.name).join(", ");
  const commentCount = social.comments.length;

  return (
    <div className="feed-social">
      <div className="feed-social-actions">
        <button
          type="button"
          className={`feed-social-btn ${shownLiked ? "active" : ""}`}
          aria-pressed={shownLiked}
          title={likers ? `Liked by ${likers}` : undefined}
          disabled={liking}
          onClick={() =>
            startLiking(async () => {
              setError(null);
              setShownLiked(!liked);
              const result = await setLike(target, !liked);
              if (result.error) setError(result.error);
            })
          }
        >
          <Icon name="heart" className={shownLiked ? "tinted" : "off"} />{" "}
          {shownLiked ? "Liked" : "Like"}
          {likeCount > 0 && <span className="feed-social-count">{likeCount}</span>}
        </button>
        <button
          type="button"
          className={`feed-social-btn ${open ? "active" : ""}`}
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          <Icon name="comment" /> Comment
          {commentCount > 0 && <span className="feed-social-count">{commentCount}</span>}
        </button>
        {likers && <span className="feed-social-likers">Liked by {likers}</span>}
      </div>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {open && (
        <div className="feed-comments">
          {social.comments.map((c) => (
            <div className="feed-comment" key={c.id}>
              <p>
                <Avatar name={c.name} avatar={c.avatar} size={26} /> <strong>{c.name}</strong>{" "}
                <span className="tiny">{formatDate(c.date)}</span>
              </p>
              <p className="feed-comment-body">{c.body}</p>
              {(c.userId === viewerId || ownItem) &&
                (confirming === c.id ? (
                  <span className="feed-comment-confirm">
                    <span className="tiny">Delete this comment?</span>
                    <button
                      type="button"
                      className="btn sm danger"
                      disabled={posting}
                      onClick={() =>
                        startPosting(async () => {
                          const result = await deleteComment(c.id);
                          setError(result.error ?? null);
                          setConfirming(null);
                        })
                      }
                    >
                      Delete it
                    </button>
                    <button type="button" className="btn sm" onClick={() => setConfirming(null)}>
                      Cancel
                    </button>
                  </span>
                ) : (
                  <button type="button" className="btn sm" onClick={() => setConfirming(c.id)}>
                    Delete
                  </button>
                ))}
            </div>
          ))}
          <form
            className="feed-comment-form"
            onSubmit={(e) => {
              e.preventDefault();
              startPosting(async () => {
                const result = await addComment(target, draft);
                setError(result.error ?? null);
                if (!result.error) setDraft("");
              });
            }}
          >
            <textarea
              aria-label="Write a comment"
              className="textarea"
              rows={2}
              maxLength={COMMENT_MAX}
              placeholder="Write a comment…"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              required
            />
            <button className="btn sm primary" type="submit" disabled={posting || !draft.trim()}>
              {posting ? "Posting…" : "Post"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
