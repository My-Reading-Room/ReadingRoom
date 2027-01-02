import type { Metadata } from "next";
import Link from "next/link";

import { LimitNote } from "@/components/LimitNote";
import { LogoutButton } from "@/components/LogoutButton";
import { getSettingsData } from "@/data/settings";
import { getShelfPrefs } from "@/data/shelf";
import { IDLE_DAYS } from "@/lib/session-policy";
import { FRIEND_LIMIT, LIMIT_REASONS } from "@/lib/social-limits";
import { profileTrackingStart } from "@/lib/tracking-start";
import { localToday } from "@/utils/local-today";
import { Icon } from "@/components/Icon";

import {
  DeleteAccountForm,
  FriendCodeForms,
  FriendEmailForm,
  FriendRelationship,
  IncomingRequestRow,
  PasswordForm,
  ProfileForm,
  SignOutEverywhereButton,
  TrackingForm,
  AvatarPicker,
} from "./SettingsForms";
import { ShelfStyleForm } from "./ShelfStyleForm";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const [
    {
      me,
      email,
      profile,
      friendships,
      friendshipsError,
      openCodes,
      sentRequests,
      incomingRequests,
      ownedGroups,
    },
    today,
    shelfPrefs,
  ] = await Promise.all([getSettingsData(), localToday(), getShelfPrefs()]);
  return (
    <>
      <div className="eyebrow">Personalization &amp; friends</div>
      <h1 className="heading">Settings</h1>
      <p className="subtitle">
        Your library is private. Only your friends can see it, and only to read.{" "}
        <Link href="/privacy">What friends and groups can see</Link>. New here?{" "}
        <Link href="/welcome">Open the getting-started checklist</Link>.
      </p>

      <section className="settings-animal" aria-labelledby="settings-animal-title">
        <h2 id="settings-animal-title" className="section-title">
          Your picture
        </h2>
        <p className="section-sub">Friends and group members see it beside your name.</p>
        <AvatarPicker name={profile.display_name} current={profile.avatar ?? null} />
      </section>

      <section className="settings-animal" id="shelf" aria-labelledby="settings-shelf-title">
        <h2 id="settings-shelf-title" className="section-title">
          Your shelf
        </h2>
        <p className="section-sub">How the shelf at the top of every page looks.</p>
        <ShelfStyleForm prefs={shelfPrefs} />
      </section>

      <div className="grid2">
        <section className="card">
          <h2 className="section-title">Your account</h2>
          <p className="section-sub">
            Only you can modify your books, sessions, goals and bookshelf.
          </p>
          <ProfileForm name={profile.display_name} />
          <div className="cardline" />
          <TrackingForm
            start={profileTrackingStart(profile) ?? today}
            goal={profile.tracking_start_goal_minutes ?? 30}
          />
          <div className="cardline" />
          <div className="cardline" />
          <h3 className="small-title">Password</h3>
          <PasswordForm />
          <div className="cardline" />
          <div className="text-sm muted">Signed in as {email}</div>
          <div className="form-footer toolbar">
            <LogoutButton />
            <SignOutEverywhereButton />
          </div>
          <p className="tiny">
            You stay signed in on a device until you log out, or after {IDLE_DAYS} days without
            using the app. &ldquo;Log out of all devices&rdquo; ends every session; other devices
            lose access within an hour.
          </p>
          <div className="cardline" />
          <h3 className="small-title">Delete account</h3>
          <p className="tiny">
            Removes your account and everything in it, permanently. Download a backup first if you
            want a copy.
          </p>
          <DeleteAccountForm ownedGroups={ownedGroups} />
        </section>
        <section className="card" id="friends">
          <h2 className="section-title">Add a friend</h2>
          <p className="section-sub">
            Each person signs up for their own account. Friends see each other&apos;s full profile,
            read-only.
          </p>
          {friendships.filter((f) => f.state === "accepted").length >= FRIEND_LIMIT && (
            <LimitNote>{LIMIT_REASONS.friends}</LimitNote>
          )}
          <FriendEmailForm sent={sentRequests} />
          <div className="cardline" />
          <FriendCodeForms openCodes={openCodes} />
        </section>
      </div>

      <div className="grid2 settings-row">
        <section className="card">
          <h2 className="section-title">Friends and requests</h2>
          <p className="section-sub">
            Accept or decline requests, and unfriend or block anyone at any time.
          </p>
          {friendshipsError ? (
            <p className="notice error">
              Your friends couldn&apos;t be loaded. Refresh to try again.
            </p>
          ) : friendships.length === 0 && incomingRequests.length === 0 ? (
            <p className="notice">No friends or requests yet.</p>
          ) : (
            <>
              {incomingRequests.map((request) => (
                <IncomingRequestRow key={request.id} request={request} />
              ))}
              {friendships.map((row) => (
                <FriendRelationship key={row.other_id} row={row} me={me} />
              ))}
            </>
          )}
          <p className="tiny">
            Unfriending or blocking ends access immediately, but can&apos;t erase screenshots or
            exports already saved.
          </p>
        </section>
      </div>

      <div className="grid2 settings-row">
        <section className="card">
          <h2 className="section-title">Import and backup</h2>
          <p className="section-sub">Your own reading records are yours to export.</p>
          <div className="toolbar form-footer">
            <Link className="btn" href="/books/add?section=import">
              <Icon name="import" /> Import Goodreads CSV
            </Link>
            <a className="btn" href="/api/export?format=json" download>
              <Icon name="export" /> Export my data (JSON)
            </a>
            <a className="btn" href="/api/export?format=csv" download>
              <Icon name="export" /> Export books (CSV)
            </a>
          </div>
          <p className="tiny">
            The backup contains your books (with reread history and notes), sessions and session
            notes, goals, reviews, shelves, reading plans, your likes, comments and group posts,
            challenges, friends, friend codes and requests you&apos;ve sent. It never includes other
            people&apos;s records.
          </p>
        </section>
        <section className="card">
          <h2 className="section-title">Install on your phones</h2>
          <p className="section-sub">Use this single web address on any phone.</p>
          <p className="text-sm install-steps">
            <strong>iPhone:</strong> Safari → Share → Add to Home Screen.
            <br />
            <strong>Android:</strong> Chrome → Menu → Install app or Add to Home Screen.
            <br />
            <strong>Desktop:</strong> Open the site in a browser.
          </p>
        </section>
      </div>
    </>
  );
}
