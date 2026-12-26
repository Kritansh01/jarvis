import { useState } from "react";
import { setDone, speak } from "./api.ts";
import type { PageProps } from "./App.tsx";
import { activeGoals, clock, dueLabel, greeting, longDate, routinesFor, summary, timeIn } from "./day.ts";
import { Icon } from "./Icon.tsx";

type Kind = "goal_id" | "routine_id";

export function Today({ profile, goals, routines, progress, date, run, openTab }: PageProps & {
  openTab: (tab: "goals" | "routines") => void;
}) {
  const [speaking, setSpeaking] = useState(false);
  const [voiceError, setVoiceError] = useState("");
  const [pending, setPending] = useState("");

  const today = routinesFor(date, routines);
  const active = activeGoals(goals);
  const done = new Set(progress.filter((p) => p.completed).map((p) => p.routine_id ?? p.goal_id!));
  const doneCount = today.filter((r) => done.has(r.id)).length;
  const time = timeIn(profile.timezone);
  const left = today.filter((r) => !done.has(r.id));
  const next = left.find((r) => r.local_time.slice(0, 5) >= time);

  async function toggle(kind: Kind, id: string) {
    setPending(id);
    await run(() => setDone(profile.user_id, date, kind, id, !done.has(id)));
    setPending("");
  }

  async function listen() {
    setSpeaking(true);
    setVoiceError("");
    try {
      await speak(summary(profile.briefing_language, profile.display_name, time, today, active, done));
    } catch (e) {
      setVoiceError((e as Error).message);
    }
    setSpeaking(false);
  }

  const tick = (kind: Kind, id: string, title: string, detail: string) => (
    <li key={id}>
      <label className="tick">
        <input type="checkbox" checked={done.has(id)} disabled={pending === id} onChange={() => toggle(kind, id)} />
        <span>
          <span className="title">{title}</span>
          {detail && <span className="detail">{detail}</span>}
        </span>
      </label>
    </li>
  );

  return (
    <>
      <header>
        <p className="muted">{longDate(date)}</p>
        <h1>{greeting(time)}{profile.display_name && `, ${profile.display_name}`}</h1>
      </header>

      <section className="hero" aria-label="Progress today">
        <Ring done={doneCount} total={today.length} />
        <div>
          <p className="hero-title">
            {!today.length ? "Nothing planned" : left.length ? `${left.length} to go` : "All done today"}
          </p>
          <p className="muted">
            {next ? `Next: ${next.title}, ${clock(next.local_time)}` : left.length ? "Some routines are past their time" : ""}
          </p>
        </div>
        {profile.voice_approved
          ? (
            <button className="primary" onClick={listen} disabled={speaking}>
              <Icon name="voice" />
              {speaking ? "Jarvis is speaking..." : "Hear today's plan"}
            </button>
          )
          : <p className="wide muted">Jarvis can read this aloud once the owner approves voice for you.</p>}
      </section>
      {voiceError && <p className="error" role="alert">{voiceError}</p>}

      <h2>Routines</h2>
      {today.length > 0
        ? <ul className="card">{today.map((r) => tick("routine_id", r.id, r.title, clock(r.local_time)))}</ul>
        : (
          <div className="empty">
            <p>No routines for today.</p>
            <button onClick={() => openTab("routines")}>Add a routine</button>
          </div>
        )}

      <h2>Worked on a goal today?</h2>
      {active.length > 0
        ? (
          <ul className="card">
            {active.map((g) => tick("goal_id", g.id, g.title, g.target_date ? dueLabel(g.target_date, date) : ""))}
          </ul>
        )
        : (
          <div className="empty">
            <p>No active goals yet.</p>
            <button onClick={() => openTab("goals")}>Add a goal</button>
          </div>
        )}
    </>
  );
}

function Ring({ done, total }: { done: number; total: number }) {
  const percent = total ? Math.round((done / total) * 100) : 0;
  return (
    <svg className="ring" viewBox="0 0 72 72" role="img" aria-label={`${done} of ${total} routines done`}>
      <circle cx="36" cy="36" r="31" />
      {percent > 0 && <circle className="value" cx="36" cy="36" r="31" pathLength="100" strokeDasharray={`${percent} 100`} />}
      <text x="36" y="42">{done}/{total}</text>
    </svg>
  );
}
