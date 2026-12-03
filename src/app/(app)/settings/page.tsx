import type { Metadata } from "next";
import Link from "next/link";

import { LogoutButton } from "@/components/LogoutButton";
import { getSettingsData } from "@/data/settings";
import { profileTrackingStart } from "@/lib/tracking-start";
import { localToday } from "@/utils/local-today";

import { FriendCodeForms, FriendRelationship, ProfileForm, TrackingForm } from "./SettingsForms";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const [{ email, profile, friendships, friendshipError, me }, today] = await Promise.all([
    getSettingsData(),
    localToday(),
  ]);
  return (
    <>
      <div className="eyebrow">Personalization &amp; sharing</div>
      <h1 className="heading">Settings</h1>
      <p className="subtitle">
        Your profile is private by default. Only accepted friends can view your reading activity, library and Insights.
      </p>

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
          <Link href="/welcome" className="btn">Revisit or resume the welcome tutorial</Link>
          <div className="text-sm muted">Signed in as {email}</div>
          <div className="form-footer">
            <LogoutButton />
          </div>
        </section>
        <section className="card">
          <h2 className="section-title">Connect with friends</h2>
          <p className="section-sub">Both people need their own account. A code only sends a request; it never grants access automatically.</p>
          <FriendCodeForms />
        </section>
      </div>

      <div className="grid2 settings-row">
        <section className="card">
          <h2 className="section-title">Friend requests</h2>
          <p className="section-sub">Accept or decline incoming requests. Your reading data stays private until you accept.</p>
          {friendshipError && <p className="notice warn" role="alert">Friends are unavailable until the Batch 07 database migration is applied.</p>}
          {friendships.filter(f => f.state === "pending").length === 0 ? <p className="notice">No pending requests.</p> :
            friendships.filter(f => f.state === "pending").map(f => <FriendRelationship key={f.other_id} row={f} me={me} />)}
        </section>
        <section className="card">
          <h2 className="section-title">Accepted friends</h2>
          <p className="section-sub">Friendship is mutual. Unfriend or block someone to revoke access for both people immediately.</p>
          {friendships.filter(f => f.state === "accepted").length === 0 ? <p className="notice">No accepted friends yet.</p> :
            friendships.filter(f => f.state === "accepted").map(f => <FriendRelationship key={f.other_id} row={f} me={me} />)}
          {friendships.filter(f => f.state === "blocked" && f.blocked_by === me).map(f => <FriendRelationship key={f.other_id} row={f} me={me} />)}
          <p className="tiny">Removing access cannot erase screenshots or exports someone already saved. Groups and their memberships are managed separately.</p>
        </section>
      </div>

      <div className="grid2 settings-row">
        <section className="card">
          <h2 className="section-title">Import and backup</h2>
          <p className="section-sub">Your own reading records are yours to export.</p>
          <div className="toolbar form-footer">
            <Link className="btn" href="/library/import">
              ⇧ Import Goodreads CSV
            </Link>
            <a className="btn" href="/api/export?format=json" download>
              ⇩ Export my data (JSON)
            </a>
            <a className="btn" href="/api/export?format=csv" download>
              ⇩ Export books (CSV)
            </a>
          </div>
          <p className="tiny">
            The backup contains your books (with reread history), sessions, exact chapters, goals,
            goal history and shelf settings. It never includes other people&apos;s records.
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
