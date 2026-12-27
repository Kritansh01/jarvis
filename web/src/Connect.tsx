import { useEffect, useState } from "react";
import { type AppRequest, CHATGPT, loadAppRequest, supabase } from "./api.ts";
import { Icon } from "./Icon.tsx";

// The permission page. Supabase opens the web app with ?authorization_id=... when ChatGPT
// wants to connect. The user is already logged in here.
export function Connect({ id }: { id: string }) {
  const [request, setRequest] = useState<AppRequest | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    loadAppRequest(id).then(
      (r) => (r.redirect ? go(r.redirect) : setRequest(r)),
      (e) => setError((e as Error).message),
    );
  }, [id]);

  function go(url: string) {
    if (new URL(url).origin === CHATGPT) location.replace(url);
    else setError("This app is not ChatGPT, so Jarvis did not connect it.");
  }

  async function answer(allow: boolean) {
    setBusy(true);
    const options = { skipBrowserRedirect: true };
    const { data, error } = allow
      ? await supabase.auth.oauth.approveAuthorization(id, options)
      : await supabase.auth.oauth.denyAuthorization(id, options);
    if (error) {
      setError(`This did not work: ${error.message}. Start again from ChatGPT.`);
      setBusy(false);
    } else go(data.redirect_url);
  }

  return (
    <main className="login">
      <span className="mark"><Icon name="voice" /></span>
      <h1>Connect ChatGPT</h1>
      {error && <p className="error" role="alert">{error}</p>}
      {!request && !error && <p className="muted">Loading...</p>}
      {request && !error && (
        <>
          <p>ChatGPT wants to use Jarvis as <strong className="email">{request.email}</strong>.</p>
          <h2>It can</h2>
          <ul>
            <li>See your routines, goals and what you did today</li>
            <li>Add routines, goals and facts about you</li>
            <li>Change routines and mark things as done</li>
          </ul>
          <h2>It cannot</h2>
          <ul>
            <li>Delete anything</li>
            <li>Read your Jarvis chats or saved facts</li>
            <li>Use your voice or AI credits</li>
          </ul>
          <p className="muted">Allow this only if you just started it in ChatGPT. You can disconnect in Settings.</p>
          <div className="stack">
            <button className="primary" disabled={busy} onClick={() => answer(true)}>
              {busy ? "One moment..." : "Allow"}
            </button>
            <button disabled={busy} onClick={() => answer(false)}>Cancel</button>
          </div>
        </>
      )}
      {error && <a href={location.pathname}>Open Jarvis</a>}
    </main>
  );
}
