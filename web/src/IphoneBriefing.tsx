import { useCallback, useEffect, useState } from "react";
import { BRIEFING_URL, type BriefingKey, createBriefingKey, loadBriefingKey, removeBriefingKey } from "./api.ts";

const day = (iso: string) => new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

function CopyRow({ label, value }: { label: string; value: string }) {
  const [state, setState] = useState("Copy");
  return (
    <li className="request">
      <span>
        <span className="title">{label}</span>
        <span className="detail address">{value}</span>
      </span>
      <button onClick={() => navigator.clipboard.writeText(value).then(() => setState("Copied"), () => setState("Failed"))}>
        {state}
      </button>
    </li>
  );
}

// Settings: the key and the steps for the iPhone Shortcut that plays the morning briefing.
export function IphoneBriefing({ audio }: { audio: boolean }) {
  const [saved, setSaved] = useState<BriefingKey | null>(null);
  const [key, setKey] = useState(""); // shown once, right after it is made
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const act = useCallback(async (change: () => Promise<string>) => {
    setBusy(true);
    setError("");
    try {
      setKey(await change());
      setSaved(await loadBriefingKey());
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }, []);
  useEffect(() => {
    act(async () => "");
  }, [act]);

  return (
    <>
      <h2>Briefing on iPhone</h2>
      <p className="muted">
        A Shortcut on your iPhone plays the briefing every morning. It needs a key that can only fetch your briefing.
      </p>
      {error && <p className="error" role="alert">{error}</p>}
      {key && (
        <>
          <p className="notice" role="status">Copy the key now. Jarvis cannot show it again. Do not share it.</p>
          <ul className="card">
            <CopyRow label="Address" value={audio ? BRIEFING_URL : `${BRIEFING_URL}?text=1`} />
            <CopyRow label="Key" value={`Bearer ${key}`} />
          </ul>
          <ol className="steps">
            <li>In the Shortcuts app, make a new shortcut called Jarvis briefing.</li>
            <li>Add Get Contents of URL and paste the address.</li>
            <li>Open its options, add a header called Authorization, and paste the key as its value.</li>
            <li>Add {audio ? "Play Sound" : "Speak Text"} after it, then run the shortcut once.</li>
            <li>Under Automation, add Time of Day, Daily, Run Immediately, and choose this shortcut.</li>
          </ol>
        </>
      )}
      {saved && !key && (
        <p>
          Key made {day(saved.created_at)}. {saved.last_used_at ? `Last used ${day(saved.last_used_at)}.` : "Not used yet."}
        </p>
      )}
      <div className="choices">
        <button
          disabled={busy}
          onClick={() => {
            if (!saved || confirm("Make a new key? The shortcut with the old key will stop working.")) act(createBriefingKey);
          }}
        >
          {saved ? "Make a new key" : "Make iPhone key"}
        </button>
        {saved && (
          <button
            className="danger"
            disabled={busy}
            onClick={() => {
              if (confirm("Remove the key? The morning shortcut will stop working.")) act(removeBriefingKey);
            }}
          >
            Remove
          </button>
        )}
      </div>
    </>
  );
}
