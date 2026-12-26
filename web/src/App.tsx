import type { Session } from "@supabase/supabase-js";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { type Everything, loadEverything, loadProgress, supabase } from "./api.ts";
import { dateIn, type Progress } from "./day.ts";
import { Goals } from "./Goals.tsx";
import { Icon } from "./Icon.tsx";
import { Routines } from "./Routines.tsx";
import { Settings } from "./Settings.tsx";
import { Today } from "./Today.tsx";

export type PageProps = Everything & {
  date: string;
  progress: Progress[];
  // Runs a change, reloads the data and shows any error. Resolves to false if it failed.
  run: (change: () => Promise<void>) => Promise<boolean>;
};

const TABS = { today: "Today", goals: "Goals", routines: "Routines", settings: "Settings" };
type Tab = keyof typeof TABS;

export function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);
  if (session === undefined) return <p className="center">Loading...</p>;
  return session ? <Dashboard key={session.user.id} /> : <Login />;
}

function Login() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: String(form.get("email")).trim(),
      password: String(form.get("password")),
    });
    setBusy(false);
    if (error) {
      setError(error.code === "invalid_credentials" ? "Wrong email or password." : `Could not log in: ${error.message}`);
    }
  }

  return (
    <main className="login">
      <span className="mark"><Icon name="voice" /></span>
      <h1>Jarvis</h1>
      <p className="muted">Log in to see your day.</p>
      <form onSubmit={submit}>
        <label>
          Email
          <input name="email" type="email" autoComplete="username" required />
        </label>
        <label>
          Password
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? "Logging in..." : "Log in"}</button>
      </form>
    </main>
  );
}

function Dashboard() {
  const [tab, setTab] = useState<Tab>("today");
  const [data, setData] = useState<Omit<PageProps, "run"> | null>(null);
  const [error, setError] = useState("");

  const run = useCallback(async (change: () => Promise<void>) => {
    try {
      await change();
      const all = await loadEverything();
      const date = dateIn(all.profile.timezone);
      setData({ ...all, date, progress: await loadProgress(date) });
      setError("");
      return true;
    } catch (e) {
      setError(navigator.onLine ? (e as Error).message : "You are offline. Check your connection.");
      return false;
    }
  }, []);

  // Load at the start, and again whenever the app is reopened: the day may have changed.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") run(async () => {});
    };
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [run]);

  function open(next: Tab) {
    setTab(next);
    scrollTo(0, 0);
  }

  const props = data && { ...data, run };
  return (
    <>
      <main>
        {error && (
          <p className="error" role="alert">
            {error} <button className="link" onClick={() => run(async () => {})}>Try again</button>
          </p>
        )}
        {!props && !error && <p className="center">Loading...</p>}
        {props && tab === "today" && <Today {...props} openTab={open} />}
        {props && tab === "goals" && <Goals {...props} />}
        {props && tab === "routines" && <Routines {...props} />}
        {props && tab === "settings" && <Settings {...props} />}
      </main>
      <nav aria-label="Pages">
        {(Object.keys(TABS) as Tab[]).map((key) => (
          <button key={key} aria-current={tab === key ? "page" : undefined} onClick={() => open(key)}>
            <Icon name={key} />
            {TABS[key]}
          </button>
        ))}
      </nav>
    </>
  );
}
