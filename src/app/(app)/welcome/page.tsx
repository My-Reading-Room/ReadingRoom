import type { Metadata } from "next";
import Link from "next/link";
import { loadWelcome, changeWelcomeProgress, saveWelcomeGoals } from "./actions";

export const metadata: Metadata = { title: "Welcome to My Reading Room" };

const steps = ["Set goals", "Bring your books", "Start reading", "Privacy & community"];

function ProgressButton({ intent, label, primary = false }: { intent: string; label: string; primary?: boolean }) {
  return <form action={changeWelcomeProgress}>
    <input type="hidden" name="intent" value={intent} />
    <button className={`btn ${primary ? "primary" : ""}`} type="submit">{label}</button>
  </form>;
}

export default async function WelcomePage({ searchParams }: PageProps<"/welcome">) {
  const data = await loadWelcome();
  const { progress } = data;
  const query = await searchParams;
  const step = progress.step;
  return <>
    <div className="eyebrow">Getting started</div>
    <h1 className="heading">Welcome to My Reading Room</h1>
    <p className="subtitle">Personalize your goals, bring your library, and log your first session. Nothing requires an import.</p>
    {progress.done ? <section className="card">
      <h2 className="section-title">Your setup is complete</h2>
      <p>You can revisit these steps without changing your existing library or goals until you explicitly save new choices.</p>
      <div className="toolbar"><Link className="btn primary" href="/library">Open my library</Link>
        <ProgressButton intent="restart" label="Revisit tutorial" /></div>
    </section> : <>
      <p className="tiny" role="status">Step {step} of 4 · {steps[step-1]}{progress.skipped ? " · resumed" : ""}</p>
      <div className="toolbar" aria-label="Tutorial steps">
        {steps.map((label, index) => <span key={label} className={`status-pill ${index + 1 === step ? "reading" : ""}`}>
          {index + 1}. {label}
        </span>)}
      </div>
      {query.error && <p className="notice error" role="alert">
        {query.error === "goals" ? "Check your annual goal, daily goal and tracking start date." : "Could not save every setting. Review existing values before trying again."}
      </p>}
      {step === 1 && <section className="card">
        <h2 className="section-title">Your reading goals</h2>
        <p className="section-sub">Set an annual books target, a daily minutes goal and when progress tracking begins. Historical reading records are preserved.</p>
        <form action={saveWelcomeGoals} className="formgrid">
          <div className="formfield"><label htmlFor="welcome-annual">Books to finish in {data.year}</label>
            <input id="welcome-annual" className="input" type="number" name="books_target" min={1} max={10000} step={1} defaultValue={data.books} required /></div>
          <div className="formfield"><label htmlFor="welcome-daily">Daily reading target (minutes)</label>
            <input id="welcome-daily" className="input" type="number" name="daily_minutes_target" min={1} max={1440} step={1} defaultValue={data.minutes} required /></div>
          <div className="formfield"><label htmlFor="welcome-start">Tracking start date</label>
            <input id="welcome-start" className="input" type="date" name="tracking_start_date" defaultValue={data.start || data.today} max={data.today} required /></div>
          <p className="tiny span2">These values change only when you press Save goals. You can adjust them later in Settings and Insights.</p>
          <div className="toolbar span2"><button className="btn primary" type="submit">Save goals &amp; continue</button></div>
        </form>
      </section>}
      {step === 2 && <section className="card">
        <h2 className="section-title">Import your books (optional)</h2>
        <p>In Goodreads, open My Books, choose Import/Export and export your library as a CSV. You can import read, currently-reading and to-read shelves.</p>
        <p>Your Goodreads CSV is the foundation. If you have a <code>reading_sessions.json</code> export, you can use the separate history import to fill missing start dates; it will not overwrite recorded dates. You do not have to import anything.</p>
        <div className="toolbar"><Link className="btn primary" href="/library/import">Open Goodreads importer</Link>
          <Link className="btn" href="/reader-tools?view=goodreads">Optional JSON history tools</Link></div>
      </section>}
      {step === 3 && <section className="card">
        <h2 className="section-title">Add a book and log a session</h2>
        <p>Search by title, author or ISBN, or add an edition manually. Set its shelf to Currently Reading, then record time and progress in Log Reading. You can return here later.</p>
        <div className="toolbar"><Link className="btn primary" href="/library/add">+ Add a book</Link>
          <Link className="btn" href="/log">Log my first session</Link>
          <Link className="btn" href="/library">My library</Link></div>
      </section>}
      {step === 4 && <section className="card">
        <h2 className="section-title">Your reading is yours</h2>
        <p>Books, session notes and unpublished reviews are private by default. You decide whether to publish written reviews to accepted friends.</p>
        <p>Current sharing uses individual invite codes; mutual accepted-friend requests and tighter friends-only permissions are planned for a later batch, not active yet.</p>
        <div className="toolbar"><Link className="btn" href="/settings">Review sharing settings</Link>
          <Link className="btn" href="/friends">Community overview</Link></div>
      </section>}
      <div className="toolbar form-footer">
        {step > 1 && <ProgressButton intent="previous" label="Previous step" />}
        {step > 1 && step < 4 && <ProgressButton intent="next" label="Continue" primary />}
        {step === 4 && <ProgressButton intent="complete" label="Finish setup" primary />}
        <ProgressButton intent="skip" label="Skip for now (resume later)" />
      </div>
    </>}
  </>;
}
