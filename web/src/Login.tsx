import { type FormEvent, useState } from "react";
import { supabase } from "./api.ts";
import { Icon } from "./Icon.tsx";

const ERRORS: Record<string, string> = {
  invalid_credentials: "Wrong email or password.",
  email_not_confirmed: "Confirm your email first. The link is in your inbox.",
  weak_password: "Choose a stronger password, at least 8 characters.",
  signup_disabled: "New accounts are closed right now.",
  over_email_send_rate_limit: "Too many emails were sent. Try again in an hour.",
  email_address_not_authorized: "Jarvis cannot send email to this address yet. Ask the owner to add you.",
};

// The link in the confirmation email comes back here with the result after the "#".
// It can hold a session token, so it is removed from the address at once.
function messageFromLink(): string {
  const result = new URLSearchParams(location.hash.slice(1));
  if (!result.has("access_token") && !result.has("error")) return "";
  history.replaceState(null, "", location.pathname);
  return result.has("error")
    ? "This link has expired or was already used. Try logging in."
    : "Your email is confirmed. You can log in now.";
}
const linkMessage = messageFromLink();

export function Login() {
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState(linkMessage);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email")).trim();
    const password = String(form.get("password"));
    setBusy(true);
    setError("");
    setMessage("");
    const { data, error } = creating
      ? await supabase.auth.signUp({
        email,
        password,
        // The iPhone app has no web address that an email could link back to.
        options: location.protocol.startsWith("http") ? { emailRedirectTo: location.origin + location.pathname } : {},
      })
      : await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) {
      setError(ERRORS[error.code ?? ""] ?? `Something went wrong: ${error.message}`);
    } else if (!data.session) {
      setCreating(false);
      setMessage(`We sent a link to ${email}. Open it to confirm your account, then log in here.`);
    }
  }

  return (
    <main className="login">
      <span className="mark"><Icon name="voice" /></span>
      <h1>{creating ? "Create account" : "Jarvis"}</h1>
      <p className="muted">
        {creating ? "Track your goals and routines with Jarvis." : "Log in to see your day."}
      </p>
      {message && <p className="notice" role="status">{message}</p>}
      <form onSubmit={submit}>
        <label>
          Email
          <input name="email" type="email" autoComplete="username" required />
        </label>
        <label>
          Password
          <input
            key={creating ? "new" : "current"}
            name="password"
            type="password"
            autoComplete={creating ? "new-password" : "current-password"}
            minLength={creating ? 8 : undefined}
            maxLength={72}
            required
          />
          {creating && <span className="hint">At least 8 characters</span>}
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>
          {busy ? "One moment..." : creating ? "Create account" : "Log in"}
        </button>
      </form>
      <p className="switch-mode">
        {creating ? "Already have an account?" : "New here?"}{" "}
        <button
          className="link"
          onClick={() => {
            setCreating(!creating);
            setError("");
            setMessage("");
          }}
        >
          {creating ? "Log in" : "Create account"}
        </button>
      </p>
    </main>
  );
}
