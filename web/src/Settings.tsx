import { type FormEvent, useState } from "react";
import { saveProfile, supabase } from "./api.ts";
import type { PageProps } from "./App.tsx";
import type { Profile } from "./day.ts";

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
        briefing_language: form.get("briefing_language") as Profile["briefing_language"],
      })
    );
    setState(ok ? "saved" : "");
  }

  return (
    <>
      <form onSubmit={submit} onChange={() => setState("")}>
        <h1>Settings</h1>
        <label>
          Jarvis aapko kya bulaye
          <input
            name="display_name"
            defaultValue={profile.display_name ?? ""}
            maxLength={80}
            autoComplete="given-name"
          />
        </label>
        <label>
          Briefing ka time
          <input name="briefing_time" type="time" defaultValue={profile.briefing_time.slice(0, 5)} required />
        </label>
        <label>
          Briefing ki bhasha
          <select name="briefing_language" defaultValue={profile.briefing_language}>
            <option value="hinglish">Hinglish</option>
            <option value="hindi">Hindi</option>
            <option value="english">English</option>
          </select>
        </label>
        <label className="switch">
          <input name="briefing_enabled" type="checkbox" defaultChecked={profile.briefing_enabled} />
          Subah ki briefing chahiye
        </label>
        <p className="muted">Roz apne aap aane wali briefing abhi bani nahi hai. Aapki pasand yahan save rahegi.</p>
        <div className="actions">
          <button className="primary" disabled={state === "busy"}>Save</button>
          {state === "saved" && <span role="status">Save ho gaya</span>}
        </div>
      </form>
      <button className="link logout" onClick={() => supabase.auth.signOut({ scope: "local" })}>
        Is device se logout
      </button>
    </>
  );
}
