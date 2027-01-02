"use client";

import { useState, useTransition } from "react";

import { useActionForm } from "@/hooks/useActionForm";
import { SEASON_LENGTHS } from "@/lib/season";

import type { GroupActionState } from "./actions";
import { ConfirmButton, Notice } from "./GroupForms";
import { choosePick, endSeason, setPlaying, startSeason } from "./season-actions";

/** The owner starts a season: this month or next, for 1 to 6 months. */
export function StartSeasonForm({
  groupId,
  thisMonth,
  nextMonth,
}: {
  groupId: string;
  /** Month names, like "January". */
  thisMonth: string;
  nextMonth: string;
}) {
  const { state, pending, onSubmit } = useActionForm<GroupActionState>(startSeason, {});
  return (
    <form className="season-form" onSubmit={onSubmit}>
      <input type="hidden" name="groupId" value={groupId} />
      <div className="formfield">
        <label htmlFor="season-when">Starts</label>
        <select id="season-when" className="select" name="when" defaultValue="this">
          <option value="this">{thisMonth} 1</option>
          <option value="next">{nextMonth} 1</option>
        </select>
      </div>
      <div className="formfield">
        <label htmlFor="season-months">Lasts</label>
        <select id="season-months" className="select" name="months" defaultValue={1}>
          {SEASON_LENGTHS.map((n) => (
            <option key={n} value={n}>
              {n === 1 ? "1 month" : `${n} months`}
            </option>
          ))}
        </select>
      </div>
      <button className="btn-paint" type="submit" disabled={pending}>
        {pending ? "Starting…" : "Start a season"}
      </button>
      <Notice state={state} />
    </form>
  );
}

export function JoinSeasonButton({ groupId, seasonId }: { groupId: string; seasonId: string }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<GroupActionState>({});
  return (
    <div>
      <button
        type="button"
        className="btn-paint"
        disabled={pending}
        onClick={() => start(async () => setResult(await setPlaying(groupId, seasonId, true)))}
      >
        {pending ? "Joining…" : "Join the season"}
      </button>
      <Notice state={result} />
    </div>
  );
}

/** Leave (a player) or end (the owner) an open season, after asking. */
export function SeasonExit({
  groupId,
  seasonId,
  playing,
  isOwner,
}: {
  groupId: string;
  seasonId: string;
  playing: boolean;
  isOwner: boolean;
}) {
  return (
    <div className="toolbar">
      {playing && (
        <ConfirmButton
          label="Stop playing"
          question="Leave the season? Your points disappear from the leaderboard."
          confirmLabel="Leave"
          run={() => setPlaying(groupId, seasonId, false)}
        />
      )}
      {isOwner && (
        <ConfirmButton
          label="End season"
          question="End it for everyone? Today is the last day that counts."
          confirmLabel="End season"
          run={() => endSeason(groupId, seasonId)}
        />
      )}
    </div>
  );
}

/** The owner chooses a month's group pick from their library. */
export function PickForm({
  groupId,
  seasonId,
  months,
  books,
}: {
  groupId: string;
  seasonId: string;
  months: { month: string; label: string }[];
  books: { id: string; title: string; author: string | null }[];
}) {
  const { state, pending, onSubmit } = useActionForm<GroupActionState>(choosePick, {});
  if (!books.length)
    return <p className="season-note">Add a book to your library to make it the group pick.</p>;
  return (
    <form className="season-form" onSubmit={onSubmit}>
      <input type="hidden" name="groupId" value={groupId} />
      <input type="hidden" name="seasonId" value={seasonId} />
      <div className="formfield">
        <label htmlFor="pick-month">Month</label>
        <select id="pick-month" className="select" name="month">
          {months.map((m) => (
            <option key={m.month} value={m.month}>
              {m.label}
            </option>
          ))}
        </select>
      </div>
      <div className="formfield season-pick-book">
        <label htmlFor="pick-book">Book from your library</label>
        <select id="pick-book" className="select" name="book">
          {books.map((b) => (
            <option key={b.id} value={b.id}>
              {b.title}
              {b.author ? ` by ${b.author}` : ""}
            </option>
          ))}
        </select>
      </div>
      <button className="btn" type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save pick"}
      </button>
      <Notice state={state} />
    </form>
  );
}
