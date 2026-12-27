import { type FormEvent, useState } from "react";
import { saveProfile, setVoiceAccess, supabase } from "./api.ts";
import type { PageProps } from "./App.tsx";
import { ChatGpt } from "./ChatGpt.tsx";
import type { Language } from "./day.ts";

export function Settings({ profile, voiceRequests, run }: PageProps) {
  const [state, setState] = useState<"" | "busy" | "saved">("");
  const [deciding, setDeciding] = useState(false);

  async function decide(userId: string, approved: boolean) {
    setDeciding(true);
    await run(() => setVoiceAccess(userId, approved));
    setDeciding(false);
  }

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
      <ChatGpt />
      {profile.is_owner && (
        <>
          <h2>Premium voice requests</h2>
          {!voiceRequests.length && <div className="empty"><p>No requests. Premium voice uses your ElevenLabs credits.</p></div>}
          {voiceRequests.length > 0 && (
            <ul className="card">
              {voiceRequests.map((v) => (
                <li key={v.user_id} className="request">
                  <span>
                    <span className="title">{v.email}</span>
                    <span className="detail">
                      {[v.display_name, v.approved ? "Approved" : "Waiting for you"].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span className="choices">
                    {!v.approved && (
                      <button className="primary" disabled={deciding} onClick={() => decide(v.user_id, true)}>Approve</button>
                    )}
                    <button disabled={deciding} onClick={() => decide(v.user_id, false)}>
                      {v.approved ? "Remove" : "Decline"}
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <button className="logout" onClick={() => supabase.auth.signOut({ scope: "local" })}>
        Log out on this device
      </button>
    </>
  );
}
