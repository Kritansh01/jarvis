import { useState } from "react";
import { saveProfile, setDone, speak } from "./api.ts";
import type { PageProps } from "./App.tsx";
import { activeGoals, clock, dueLabel, greeting, longDate, routinesFor, summary, timeIn } from "./day.ts";
import { speakFree } from "./freeVoice.ts";
import { Icon } from "./Icon.tsx";

type Kind = "goal_id" | "routine_id";

export function Today({ profile, goals, routines, progress, voiceRequests, date, run, openTab }: PageProps & {
  openTab: (tab: "goals" | "routines" | "settings") => void;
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
  const premium = profile.premium_voice && profile.voice_approved;
  const waiting = voiceRequests.filter((v) => !v.approved).length;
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
      const text = summary(profile.briefing_language, profile.display_name, time, today, active, done);
      await (premium ? speak(text) : speakFree(text, profile.briefing_language));
    } catch (e) {
      setVoiceError((e as Error).message);
    }
    setSpeaking(false);
  }

  async function switchVoice(on: boolean) {
    setPending("voice");
    setVoiceError("");
    await run(() => saveProfile(profile.user_id, { premium_voice: on }));
    setPending("");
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

      {waiting > 0 && (
        <button className="requests" onClick={() => openTab("settings")}>
          {waiting === 1 ? "1 person wants" : `${waiting} people want`} the premium voice
          <Icon name="next" />
        </button>
      )}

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
        <button className="primary" onClick={listen} disabled={speaking}>
          <Icon name="voice" />
          {speaking ? "Jarvis is speaking..." : "Hear today's plan"}
        </button>
        <label className="toggle">
          <span>Premium voice</span>
          <input
            type="checkbox"
            role="switch"
            checked={profile.premium_voice}
            disabled={pending === "voice" || speaking}
            onChange={(e) => switchVoice(e.target.checked)}
          />
        </label>
        {profile.premium_voice && !premium && (
          <p className="note" role="status">
            Premium voice needs approval from Kritansh. Your request has been sent to Kritansh. Until then,
            you will hear the free voice.
          </p>
        )}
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
