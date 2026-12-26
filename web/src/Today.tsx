import { useState } from "react";
import { setDone, speak } from "./api.ts";
import type { PageProps } from "./App.tsx";
import { activeGoals, clock, greeting, hourIn, routinesFor, shortDate, summary } from "./day.ts";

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
  const hour = hourIn(profile.timezone);
  const fullDate = new Date(`${date}T00:00:00Z`).toLocaleDateString("en-IN", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  async function toggle(kind: Kind, id: string) {
    setPending(id);
    await run(() => setDone(profile.user_id, date, kind, id, !done.has(id)));
    setPending("");
  }

  async function listen() {
    setSpeaking(true);
    setVoiceError("");
    try {
      await speak(summary(profile.display_name, hour, today, active, done));
    } catch (e) {
      setVoiceError((e as Error).message);
    }
    setSpeaking(false);
  }

  const tick = (kind: Kind, id: string, title: string, detail: string) => (
    <li key={id}>
      <label className="tick">
        <input type="checkbox" checked={done.has(id)} disabled={pending === id} onChange={() => toggle(kind, id)} />
        <span className="title">{title}</span>
        <span className="detail">{detail}</span>
      </label>
    </li>
  );

  return (
    <>
      <header>
        <p className="muted">{fullDate}</p>
        <h1>{greeting(hour)}{profile.display_name && `, ${profile.display_name}`}</h1>
      </header>
      <button className="primary listen" onClick={listen} disabled={speaking}>
        {speaking ? "Jarvis bol raha hai..." : "Aaj ka plan suno"}
      </button>
      {voiceError && <p className="error" role="alert">{voiceError}</p>}

      <h2>
        Routines
        {today.length > 0 && (
          <span className="count">{today.filter((r) => done.has(r.id)).length} / {today.length}</span>
        )}
      </h2>
      {today.length > 0
        ? <ul className="card">{today.map((r) => tick("routine_id", r.id, r.title, clock(r.local_time)))}</ul>
        : (
          <p className="empty">
            Aaj koi routine nahi hai. <button className="link" onClick={() => openTab("routines")}>Routine jodo</button>
          </p>
        )}

      <h2>Aaj goal par kaam kiya?</h2>
      {active.length > 0
        ? (
          <ul className="card">
            {active.map((g) => tick("goal_id", g.id, g.title, g.target_date ? `${shortDate(g.target_date)} tak` : ""))}
          </ul>
        )
        : (
          <p className="empty">
            Koi active goal nahi hai. <button className="link" onClick={() => openTab("goals")}>Goal jodo</button>
          </p>
        )}
    </>
  );
}
