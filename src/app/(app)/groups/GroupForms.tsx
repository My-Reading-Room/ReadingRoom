"use client";

import { useState, useTransition } from "react";

import { useActionForm } from "@/hooks/useActionForm";
import { GROUP_NAME_MAX, GROUP_POST_MAX } from "@/lib/groups";

import {
  addMember,
  addPost,
  createGroup,
  deleteGroup,
  deletePost,
  removeMember,
  renameGroup,
  type GroupActionState,
} from "./actions";

export function Notice({ state }: { state: GroupActionState }) {
  if (state.error)
    return (
      <p className="notice error" role="alert">
        {state.error}
      </p>
    );
  return state.message ? (
    <p className="notice" role="status">
      {state.message}
    </p>
  ) : null;
}

/** A button that asks in the page before running a destructive action. */
export function ConfirmButton({
  label,
  question,
  confirmLabel,
  run,
}: {
  label: string;
  question: string;
  confirmLabel: string;
  run: () => Promise<GroupActionState>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  const [result, setResult] = useState<GroupActionState>({});
  return (
    <span className="inline">
      {confirming ? (
        <>
          <span className="tiny">{question}</span>
          <button
            type="button"
            className="btn sm danger"
            disabled={pending}
            onClick={() =>
              start(async () => {
                setResult(await run());
                setConfirming(false);
              })
            }
          >
            {confirmLabel}
          </button>
          <button type="button" className="btn sm" onClick={() => setConfirming(false)}>
            Cancel
          </button>
        </>
      ) : (
        <button type="button" className="btn sm" onClick={() => setConfirming(true)}>
          {label}
        </button>
      )}
      <Notice state={result} />
    </span>
  );
}

export function CreateGroupForm() {
  const create = useActionForm<GroupActionState>(createGroup, {});
  return (
    <form className="toolbar" onSubmit={create.onSubmit}>
      <input
        className="input"
        name="name"
        required
        maxLength={GROUP_NAME_MAX}
        placeholder="Group name, e.g. Family"
        aria-label="Group name"
      />
      <button className="btn primary" type="submit" disabled={create.pending}>
        {create.pending ? "Creating…" : "Create group"}
      </button>
      <Notice state={create.state} />
    </form>
  );
}

/** Owner: rename or delete. Member: leave. */
export function GroupSettings({
  groupId,
  name,
  isOwner,
  viewerId,
}: {
  groupId: string;
  name: string;
  isOwner: boolean;
  viewerId: string;
}) {
  const rename = useActionForm<GroupActionState>(renameGroup, {});
  const [editing, setEditing] = useState(false);
  if (!isOwner)
    return (
      <ConfirmButton
        label="Leave group"
        question="Leave this group?"
        confirmLabel="Leave"
        run={() => removeMember(groupId, viewerId)}
      />
    );
  return (
    <div className="toolbar">
      {editing ? (
        <form
          className="toolbar"
          onSubmit={(e) => {
            rename.onSubmit(e);
            setEditing(false);
          }}
        >
          <input type="hidden" name="groupId" value={groupId} />
          <input
            className="input"
            name="name"
            required
            maxLength={GROUP_NAME_MAX}
            defaultValue={name}
            aria-label="Group name"
          />
          <button className="btn sm primary" type="submit" disabled={rename.pending}>
            Save
          </button>
          <button type="button" className="btn sm" onClick={() => setEditing(false)}>
            Cancel
          </button>
        </form>
      ) : (
        <button type="button" className="btn sm" onClick={() => setEditing(true)}>
          Rename
        </button>
      )}
      <ConfirmButton
        label="Delete group"
        question="Delete this group and all its posts?"
        confirmLabel="Delete it"
        run={() => deleteGroup(groupId)}
      />
      <Notice state={rename.state} />
    </div>
  );
}

export function AddMemberForm({
  groupId,
  friends,
}: {
  groupId: string;
  /** The owner's friends who aren't in the group yet. */
  friends: { id: string; name: string }[];
}) {
  const add = useActionForm<GroupActionState>(addMember, {});
  if (!friends.length)
    return (
      <p className="tiny">
        All your friends are in this group. Add friends with a friend code in Settings.
      </p>
    );
  return (
    <form className="toolbar" onSubmit={add.onSubmit}>
      <input type="hidden" name="groupId" value={groupId} />
      <select className="select" name="userId" aria-label="Friend to add" required>
        {friends.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        ))}
      </select>
      <button className="btn sm primary" type="submit" disabled={add.pending}>
        Add to group
      </button>
      <Notice state={add.state} />
    </form>
  );
}

export function RemoveMemberButton({ groupId, userId }: { groupId: string; userId: string }) {
  return (
    <ConfirmButton
      label="Remove"
      question="Remove from the group?"
      confirmLabel="Remove"
      run={() => removeMember(groupId, userId)}
    />
  );
}

export function PostComposer({ groupId }: { groupId: string }) {
  const [draft, setDraft] = useState("");
  const [pending, start] = useTransition();
  const [result, setResult] = useState<GroupActionState>({});
  return (
    <form
      className="group-post-form"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData();
        form.set("groupId", groupId);
        form.set("body", draft);
        start(async () => {
          const outcome = await addPost({}, form);
          setResult(outcome.error ? outcome : {});
          if (!outcome.error) setDraft("");
        });
      }}
    >
      <textarea
        className="textarea"
        rows={3}
        maxLength={GROUP_POST_MAX}
        placeholder="Share something with the group…"
        aria-label="New post"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        required
      />
      <div className="toolbar">
        <button className="btn primary" type="submit" disabled={pending || !draft.trim()}>
          {pending ? "Posting…" : "Post"}
        </button>
        <Notice state={result} />
      </div>
    </form>
  );
}

export function DeletePostButton({ groupId, postId }: { groupId: string; postId: string }) {
  return (
    <ConfirmButton
      label="Delete"
      question="Delete this post?"
      confirmLabel="Delete it"
      run={() => deletePost(groupId, postId)}
    />
  );
}
