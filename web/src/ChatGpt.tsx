import { useCallback, useEffect, useState } from "react";
import { type ConnectedApp, loadConnectedApps, MCP_URL, supabase } from "./api.ts";

// Settings: how to use Jarvis inside ChatGPT, and which connections exist.
export function ChatGpt() {
  const [apps, setApps] = useState<ConnectedApp[]>([]);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(() => loadConnectedApps().then(setApps, () => setError("Could not load connected apps.")), []);
  useEffect(() => {
    load();
  }, [load]);

  async function disconnect(clientId: string) {
    if (!confirm("Disconnect ChatGPT from Jarvis?")) return;
    const { error } = await supabase.auth.oauth.revokeGrant({ clientId });
    setError(error ? "Could not disconnect. Try again." : "");
    await load();
  }

  return (
    <>
      <h2>Use Jarvis in ChatGPT</h2>
      <p className="muted">
        Plan in ChatGPT and save it here. On a computer, open chatgpt.com/plugins, choose Add, then Add custom MCP server,
        and paste this address. Choose OAuth.
      </p>
      <p className="address">{MCP_URL}</p>
      <button
        className="copy"
        onClick={() =>
          navigator.clipboard.writeText(MCP_URL).then(
            () => setCopied(true),
            () => setError("Copying did not work in this browser."),
          )}
      >
        {copied ? "Copied" : "Copy the address"}
      </button>
      {error && <p className="error" role="alert">{error}</p>}
      {apps.length > 0 && (
        <ul className="card">
          {apps.map((a) => (
            <li key={a.id} className="request">
              <span>
                <span className="title">{a.name}</span>
                <span className="detail">Connected {new Date(a.since).toLocaleDateString("en-IN", { dateStyle: "medium" })}</span>
              </span>
              <button className="danger" onClick={() => disconnect(a.id)}>Disconnect</button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
