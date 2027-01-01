"use client";

import { useEffect, useRef, useState, useTransition } from "react";

import { Avatar } from "@/components/Avatar";
import { useActionForm } from "@/hooks/useActionForm";
import { useLocalToday } from "@/hooks/useLocalToday";
import { useSignOut } from "@/hooks/useSignOut";
import {
  AVATAR_THEMES,
  avatarName,
  INITIALS_COLORS,
  initialsColor,
  initialsValue,
  isAvatar,
} from "@/lib/avatars";
import type { FriendRow } from "@/lib/friendship";

import {
  changeFriendship,
  changePassword,
  createFriendCode,
  redeemFriendCode,
  saveAvatar,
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

const INITIALS = "Initials";

/**
 * Pick a picture or your initials. One theme shows at a time, so the list stays
 * short on a phone; the choice is kept while you look at other themes and shown
 * beside the save button. Real radio buttons, so arrow keys and screen readers
 * work without extra code. The choice is marked by a gold patch, bold text and
 * an underline, not color alone.
 */
export function AvatarPicker({ name, current }: { name: string; current: string | null }) {
  const { state, pending, onSubmit } = useActionForm<SettingsState>(saveAvatar, {});
  const [choice, setChoice] = useState(current ?? "");
  // Opens on the theme of the saved picture; initials open on the first theme.
  const [theme, setTheme] = useState<string>(
    () =>
      AVATAR_THEMES.find((t) => (t.ids as readonly string[]).includes(current ?? ""))?.title ??
      AVATAR_THEMES[0].title,
  );
  // Kept apart from the choice, so the preview is always initials and a color
  // survives a look at the pictures.
  const [color, setColor] = useState(() => initialsColor(current));
  const initials = !isAvatar(choice);
  const shown = AVATAR_THEMES.find((t) => t.title === theme);
  return (
    <form onSubmit={onSubmit} className="avatar-picker">
      {/* The choice may be in a theme that isn't showing, so it is sent from here. */}
      <input type="hidden" name="avatar" value={choice} />
      <div className="formfield">
        <label htmlFor="avatar-theme">Theme</label>
        <select
          id="avatar-theme"
          className="select"
          value={theme}
          onChange={(e) => setTheme(e.target.value)}
        >
          {AVATAR_THEMES.map((t) => (
            <option key={t.title}>{t.title}</option>
          ))}
          <option>{INITIALS}</option>
        </select>
      </div>
      {shown ? (
        <fieldset key={theme}>
          <legend className="sr-only">{theme}</legend>
          <div className="avatar-grid">
            {shown.ids.map((id) => (
              <label key={id} className="avatar-option">
                <input
                  type="radio"
                  name="picture"
                  value={id}
                  checked={choice === id}
                  onChange={() => setChoice(id)}
                />
                <Avatar name={name} avatar={id} size={56} />
                <span>{avatarName(id)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : (
        <>
          <fieldset>
            <legend className="sr-only">Initials</legend>
            <div className="avatar-grid">
              <label className="avatar-option">
                <input
                  type="radio"
                  name="picture"
                  value={initialsValue(color)}
                  checked={initials}
                  onChange={() => setChoice(initialsValue(color))}
                />
                <Avatar name={name} avatar={initialsValue(color)} size={56} />
                <span>My initials</span>
              </label>
            </div>
          </fieldset>
          <fieldset>
            <legend>Color behind your initials</legend>
            <div className="avatar-grid">
              {INITIALS_COLORS.map((c) => (
                <label key={c} className="avatar-option">
                  <input
                    type="radio"
                    name="initials_color"
                    value={c}
                    checked={initials && color === c}
                    onChange={() => {
                      setColor(c);
                      setChoice(initialsValue(c));
                    }}
                  />
                  <Avatar name={name} avatar={initialsValue(c)} size={44} />
                  <span>{c.charAt(0).toUpperCase() + c.slice(1)}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </>
      )}
      <div className="avatar-picker-footer">
        <span className="avatar-chosen">
          <Avatar name={name} avatar={choice} size={44} />
          <span>{isAvatar(choice) ? avatarName(choice) : "My initials"}</span>
        </span>
        <button
          className="btn-paint"
          type="submit"
          disabled={pending || choice === (current ?? "")}
        >
          {pending ? "Saving…" : initials ? "Save my initials" : "Save my picture"}
        </button>
        <Result state={state} />
      </div>
    </form>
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

/**
 * Friend codes: give yours to someone, or send a request with theirs. A code
 * only starts a request; nobody sees anything until it is accepted.
 */
export function FriendCodeForms() {
  const invite = useActionForm<SettingsState>(createFriendCode, {});
  const redeem = useActionForm<SettingsState>(redeemFriendCode, {});
  const [copied, setCopied] = useState(false);
  return (
    <>
      <form onSubmit={invite.onSubmit}>
        <p className="tiny">
          Give this one-use code to someone you want to be friends with. They use it to send you a
          request, which you then accept or decline.
        </p>
        <button className="btn primary form-footer" type="submit" disabled={invite.pending}>
          Create a friend code
        </button>
      </form>
      {invite.state.code ? (
        <div className="notice">
          <label htmlFor="friend-code-display">Copy this one-use code (valid for 7 days)</label>
          <div className="inline">
            <input id="friend-code-display" className="input" readOnly value={invite.state.code} />
            <button
              type="button"
              className="btn sm"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(invite.state.code!);
                  setCopied(true);
                } catch {
                  setCopied(false);
                }
              }}
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      ) : (
        <Result state={invite.state} />
      )}
      <div className="cardline" />
      <form onSubmit={redeem.onSubmit}>
        <div className="formfield">
          <label htmlFor="friend-code">Have someone&apos;s friend code?</label>
          <div className="inline">
            <input
              id="friend-code"
              name="code"
              className="input"
              placeholder="Paste their code"
              maxLength={32}
              autoComplete="off"
              required
            />
            <button className="btn" type="submit" disabled={redeem.pending}>
              Send request
            </button>
          </div>
        </div>
        <Result state={redeem.state} />
      </form>
    </>
  );
}

const STATUS: Record<string, string> = {
  incoming: "Wants to be friends",
  outgoing: "Request sent",
  accepted: "Friend",
  blockedByMe: "Blocked",
  blocked: "Unavailable",
  declined: "Declined",
};

/** One relationship and the actions it allows. Unfriending and blocking ask first. */
export function FriendRelationship({ row, me }: { row: FriendRow; me: string }) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<SettingsState>({});
  const [confirm, setConfirm] = useState<"unfriend" | "block" | null>(null);
  const incoming = row.state === "pending" && row.requested_by !== me;
  const outgoing = row.state === "pending" && row.requested_by === me;
  const blockedByMe = row.state === "blocked" && row.blocked_by === me;
  const status = incoming
    ? "incoming"
    : outgoing
      ? "outgoing"
      : blockedByMe
        ? "blockedByMe"
        : row.state;
  const apply = (action: string) =>
    startTransition(async () => {
      setResult(await changeFriendship(row.other_id, action));
      setConfirm(null);
    });
  const name = row.display_name || "Reader";
  return (
    <div className="session-breakdown">
      <div className="inline share-row">
        <strong>{name}</strong>
        <span className="status-pill">{STATUS[status]}</span>
      </div>
      <div className="toolbar form-footer">
        {incoming && (
          <>
            <button
              type="button"
              className="btn sm primary"
              disabled={pending}
              onClick={() => apply("accept")}
            >
              Accept
            </button>
            <button
              type="button"
              className="btn sm"
              disabled={pending}
              onClick={() => apply("decline")}
            >
              Decline
            </button>
          </>
        )}
        {outgoing && (
          <button
            type="button"
            className="btn sm"
            disabled={pending}
            onClick={() => apply("cancel")}
          >
            Cancel request
          </button>
        )}
        {row.state === "accepted" && (
          <button
            type="button"
            className="btn sm"
            disabled={pending}
            onClick={() => setConfirm("unfriend")}
          >
            Unfriend
          </button>
        )}
        {(row.state === "accepted" || row.state === "pending") && (
          <button
            type="button"
            className="btn sm danger"
            disabled={pending}
            onClick={() => setConfirm("block")}
          >
            Block
          </button>
        )}
        {blockedByMe && (
          <button
            type="button"
            className="btn sm"
            disabled={pending}
            onClick={() => apply("unblock")}
          >
            Unblock
          </button>
        )}
      </div>
      {confirm && (
        <div className="notice warn confirm-box">
          <p>
            {confirm === "block" ? "Block" : "Unfriend"} {name}? Neither of you will be able to see
            the other&apos;s profile from now on
            {confirm === "block" ? ", and they can't send you requests" : ""}. This can&apos;t erase
            anything already saved.
          </p>
          <button
            className="btn sm danger"
            type="button"
            disabled={pending}
            onClick={() => apply(confirm)}
          >
            {confirm === "block" ? "Block" : "Unfriend"}
          </button>{" "}
          <button className="btn sm" type="button" onClick={() => setConfirm(null)}>
            Cancel
          </button>
        </div>
      )}
      <Result state={result} />
    </div>
  );
}

/** Change your password; other devices are signed out (#18). */
export function PasswordForm() {
  const { state, pending, onSubmit } = useActionForm<SettingsState>(changePassword, {});
  const form = useRef<HTMLFormElement>(null);
  // Clear the password fields after a change; the message stays (no remount).
  useEffect(() => {
    if (state.message) form.current?.reset();
  }, [state]);
  const field = (name: string, label: string, autoComplete: string) => (
    <div className="formfield">
      <label htmlFor={`setting-${name}`}>{label}</label>
      <input
        id={`setting-${name}`}
        name={name}
        type="password"
        className="input"
        autoComplete={autoComplete}
        minLength={name === "currentPassword" ? undefined : 8}
        maxLength={256}
        required
      />
    </div>
  );
  return (
    <form ref={form} onSubmit={onSubmit}>
      {field("currentPassword", "Current password", "current-password")}
      {field("password", "New password", "new-password")}
      {field("confirmPassword", "Confirm new password", "new-password")}
      <button className="btn form-footer" type="submit" disabled={pending}>
        {pending ? "Changing…" : "Change password"}
      </button>
      <Result state={state} />
    </form>
  );
}

/** Sign out of every device, this one too (#18), after an in-page confirmation. */
export function SignOutEverywhereButton() {
  const [confirming, setConfirming] = useState(false);
  const { signOut, pending, confirmLoss, cancel } = useSignOut({ everywhere: true });
  if (confirmLoss)
    return (
      <span className="notice warn" role="alert">
        Reading logs saved offline on this device haven&apos;t synced yet. Logging out deletes them.{" "}
        <button type="button" className="btn sm danger" onClick={signOut} disabled={pending}>
          Log out anyway
        </button>{" "}
        <button type="button" className="btn sm" onClick={cancel}>
          Stay signed in
        </button>
      </span>
    );
  return confirming ? (
    <span className="inline">
      <span className="tiny">Sign out on every phone and computer, including this one?</span>
      <button type="button" className="btn sm danger" onClick={signOut} disabled={pending}>
        {pending ? "Logging out…" : "Log out everywhere"}
      </button>
      <button type="button" className="btn sm" onClick={() => setConfirming(false)}>
        Cancel
      </button>
    </span>
  ) : (
    <button type="button" className="btn sm" onClick={() => setConfirming(true)}>
      Log out of all devices
    </button>
  );
}
