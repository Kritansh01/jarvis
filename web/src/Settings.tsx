import { type FormEvent, useState } from "react";
import { saveProfile, supabase } from "./api.ts";
import type { PageProps } from "./App.tsx";
import type { Language } from "./day.ts";

export function Settings({ profile, run }: PageProps) {
  const [state, setState] = useState<"" | "busy" | "saved">("");

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setState("busy");
    const ok = await run(() =>
      saveProfile(profile.user_id, {
        display_name: String(form.get("display_name")).trim() || null,
        briefing_enabled: form.get("briefing_enabled") === "on",
        briefing_time: String(form.get("briefing_time")),
        briefing_language: form.get("briefing_language") as Language,
      })
    );
    setState(ok ? "saved" : "");
  }

  return (
    <>
      <form onSubmit={submit} onChange={() => setState("")}>
        <h1>Settings</h1>
        <label>
          What should Jarvis call you?
          <input
            name="display_name"
            defaultValue={profile.display_name ?? ""}
            maxLength={80}
            autoComplete="given-name"
          />
        </label>
        <label>
          Jarvis speaks in
          <select name="briefing_language" defaultValue={profile.briefing_language}>
            <option value="english">English</option>
            <option value="hinglish">Hinglish</option>
            <option value="hindi">Hindi</option>
          </select>
        </label>
        <label>
          Morning briefing time
          <input name="briefing_time" type="time" defaultValue={profile.briefing_time.slice(0, 5)} required />
        </label>
        <label className="switch">
          <input name="briefing_enabled" type="checkbox" defaultChecked={profile.briefing_enabled} />
          I want a morning briefing
        </label>
        <p className="muted">The automatic morning briefing is not ready yet. Your choices are saved for it.</p>
        <button className="primary" disabled={state === "busy"}>
          {state === "busy" ? "Saving..." : state === "saved" ? "Saved" : "Save"}
        </button>
      </form>
      <button className="logout" onClick={() => supabase.auth.signOut({ scope: "local" })}>
        Log out on this device
      </button>
    </>
  );
}
