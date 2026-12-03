"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { FriendRow } from "@/data/settings";

import { useActionForm } from "@/hooks/useActionForm";
import { useLocalToday } from "@/hooks/useLocalToday";

import {
  createFriendCode,
  redeemFriendCode,
  changeFriendship,
  saveProfile,
  saveTrackingStart,
  type SettingsState,
} from "./actions";

function Result({ state }: { state: SettingsState }) {
  if (!state.error && !state.message) return null;
  return (
    <div className={`notice ${state.error ? "error" : ""}`} role={state.error ? "alert" : "status"}>
      {state.error ?? state.message}
    </div>
  );
}

export function ProfileForm({ name }: { name: string }) {
  const { state, pending, onSubmit } = useActionForm<SettingsState>(saveProfile, {});
  return (
    <form onSubmit={onSubmit}>
      <div className="formfield">
        <label htmlFor="setting-name">Display name</label>
        <input
          id="setting-name"
          name="display_name"
          className="input"
          defaultValue={name}
          maxLength={80}
          required
        />
      </div>
      <button className="btn primary form-footer" type="submit" disabled={pending}>
        Save profile
      </button>
      <Result state={state} />
    </form>
  );
}

export function TrackingForm({ start, goal }: { start: string; goal: number }) {
  const today = useLocalToday();
  const { state, pending, onSubmit } = useActionForm<SettingsState>(saveTrackingStart, {});
  return (
    <form onSubmit={onSubmit}>
      <input type="hidden" name="today" value={today} />
      <div className="formfield">
        <label htmlFor="setting-tracking-start">Tracking start date</label>
        <input
          id="setting-tracking-start"
          name="tracking_start_date"
          className="input narrow"
          type="date"
          max={today || undefined}
          defaultValue={start}
          required
        />
        <p className="tiny">
          Weekly, monthly and year-to-date metrics, plus daily goal progress, begin on this date.
          Earlier sessions and book history stay saved.
        </p>
      </div>
      <div className="formfield">
        <label htmlFor="setting-tracking-goal">Starting daily goal (minutes)</label>
        <input
          id="setting-tracking-goal"
          name="tracking_start_goal_minutes"
          className="input narrow"
          type="number"
          inputMode="numeric"
          min={1}
          max={1440}
          step={1}
          defaultValue={goal}
          required
        />
        <p className="tiny">
          The daily goal in effect when tracking begins. Later dated goal changes remain unchanged.
        </p>
      </div>
      <button className="btn form-footer" type="submit" disabled={pending}>
        Save tracking start date
      </button>
      <Result state={state} />
    </form>
  );
}

/** Two-way relationships: redeeming a code sends a request; the recipient
 * must explicitly accept it before either profile becomes visible.
 */
export function FriendCodeForms() {
  const invite = useActionForm<SettingsState>(createFriendCode, {});
  const redeem = useActionForm<SettingsState>(redeemFriendCode, {});
  const [copied, setCopied] = useState(false);
  return <>
    <form onSubmit={invite.onSubmit}>
      <p className="tiny">Give this private one-use code to someone you want to become friends with. They will send you a request using it, which you can accept or decline.</p>
      <button className="btn primary form-footer" type="submit" disabled={invite.pending}>Create friend invitation code</button>
    </form>
    {invite.state.code ? <div className="notice">
      <label htmlFor="friend-invite-display">One-use code · valid for 7 days</label>
      <div className="inline">
        <input id="friend-invite-display" className="input" readOnly value={invite.state.code} />
        <button type="button" className="btn sm" onClick={async () => {
          try { await navigator.clipboard.writeText(invite.state.code!); setCopied(true); }
          catch { setCopied(false); }
        }}>{copied ? "Copied" : "Copy"}</button>
      </div>
    </div> : <Result state={invite.state} />}
    <div className="cardline" />
    <form onSubmit={redeem.onSubmit}>
      <div className="formfield">
        <label htmlFor="friend-invite-code">Received a friend's code?</label>
        <div className="inline">
          <input id="friend-invite-code" name="code" className="input" maxLength={32}
            placeholder="Paste invitation code" required />
          <button className="btn" disabled={redeem.pending}>Send request</button>
        </div>
      </div>
      <Result state={redeem.state} />
    </form>
    <p className="tiny">Both libraries are private until a request is accepted. No Summary or Full access settings are needed.</p>
  </>;
}

export function FriendRelationship({ row, me }: { row: FriendRow; me: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<SettingsState>({});
  const [confirm, setConfirm] = useState<string | null>(null);
  const inbound = row.state === "pending" && row.requested_by !== me;
  const outbound = row.state === "pending" && row.requested_by === me;
  const blockedByMe = row.state === "blocked" && row.blocked_by === me;
  const doAction = (action: string) => startTransition(async () => {
    const updated = await changeFriendship(row.other_id, action);
    setResult(updated);
    setConfirm(null);
    if (!updated.error) router.refresh();
  });
  const danger = confirm === "block" || confirm === "unfriend";
  return <div className="session-breakdown">
    <div className="inline share-row">
      <strong>{row.display_name || "Reader"}</strong>
      <span className="status-pill">
        {inbound ? "Request received" : outbound ? "Waiting for acceptance" :
        row.state === "accepted" ? "Friend" : blockedByMe ? "Blocked" :
        row.state === "blocked" ? "Unavailable" : "Declined"}
      </span>
    </div>
    <div className="toolbar form-footer">
      {inbound && <><button type="button" className="btn sm primary" disabled={pending} onClick={() => doAction("accept")}>Accept</button>
        <button type="button" className="btn sm" disabled={pending} onClick={() => doAction("decline")}>Decline</button></>}
      {outbound && <button type="button" className="btn sm" disabled={pending} onClick={() => doAction("cancel")}>Cancel request</button>}
      {row.state === "accepted" && <><button type="button" className="btn sm" disabled={pending} onClick={() => setConfirm("unfriend")}>Unfriend</button>
        <button type="button" className="btn sm danger" disabled={pending} onClick={() => setConfirm("block")}>Block</button></>}
      {row.state === "pending" && <button type="button" className="btn sm danger" disabled={pending} onClick={() => setConfirm("block")}>Block</button>}
      {blockedByMe && <button type="button" className="btn sm" disabled={pending} onClick={() => doAction("unblock")}>Unblock</button>}
    </div>
    {confirm && <div className="notice warn">
      <p>{danger ? `${confirm === "block" ? "Block" : "Unfriend"} ${row.display_name}? You will both lose access to each other's profiles immediately. Existing screenshots cannot be recalled.` : "Confirm this change?"}</p>
      <button type="button" className="btn sm danger" disabled={pending} onClick={() => doAction(confirm)}>Confirm {confirm}</button>{" "}
      <button type="button" className="btn sm" disabled={pending} onClick={() => setConfirm(null)}>Cancel</button>
    </div>}
    <Result state={result} />
  </div>;
}
