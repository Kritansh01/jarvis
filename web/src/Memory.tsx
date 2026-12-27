import { useCallback, useEffect, useState } from "react";
import { addMemories, loadMemories, type MemoryRow, removeMemory } from "./api.ts";
import { splitText } from "./day.ts";
import { Icon } from "./Icon.tsx";

const CHATGPT_PROMPT =
  "Write down everything you know about me from your memory and our chats, so that I can give it to another assistant. " +
  "Cover: who I am, my job, skills and experience, my job change plan, career goals, gym and health, diet, daily routine, " +
  "habits, preferences, and decisions we made. Use short, separate paragraphs of facts. Leave out passwords, card numbers and ID numbers.";
const MAX_IMPORT = 20_000;

// Everything Jarvis remembers. The user can add to it, paste in what ChatGPT knows, and delete.
export function Memory({ close }: { close: () => void }) {
  const [rows, setRows] = useState<MemoryRow[] | null>(null);
  const [text, setText] = useState("");
  const [state, setState] = useState<"" | "busy" | "saved" | "copied">("");
  const [error, setError] = useState("");

  const act = useCallback(async (change: () => Promise<void>, after: "" | "saved" = "") => {
    setState("busy");
    setError("");
    try {
      await change();
      setRows(await loadMemories());
      setState(after);
      return true;
    } catch (e) {
      setError((e as Error).message);
      setState("");
      return false;
    }
  }, []);
  useEffect(() => {
    act(async () => {});
  }, [act]);

  return (
    <>
      <button className="back" onClick={close}><Icon name="back" />Back</button>
      <header><h1>What Jarvis knows</h1></header>
      <p className="muted">Jarvis uses this in every answer and adds new facts as you talk.</p>

      <h2>Bring what ChatGPT knows</h2>
      <p className="muted">
        Jarvis cannot open your ChatGPT chats. Copy this request, send it in ChatGPT, then paste its answer below.
      </p>
      <button
        className="copy"
        onClick={() =>
          navigator.clipboard.writeText(CHATGPT_PROMPT).then(
            () => setState("copied"),
            () => setError("Copying did not work in this browser."),
          )}
      >
        {state === "copied" ? "Copied" : "Copy the request for ChatGPT"}
      </button>

      <form
        className="import"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await act(() => addMemories(splitText(text, 1500)), "saved")) setText("");
        }}
      >
        <label>
          About me
          <textarea
            rows={6}
            maxLength={MAX_IMPORT}
            value={text}
            placeholder="Paste ChatGPT's answer, or write anything Jarvis should know"
            onChange={(e) => {
              setText(e.target.value);
              setState("");
            }}
          />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={state === "busy" || !text.trim()}>
          {state === "busy" ? "One moment..." : state === "saved" ? "Saved" : "Save"}
        </button>
      </form>

      <h2>Saved facts{rows && rows.length > 0 && ` (${rows.length})`}</h2>
      {rows && !rows.length && <div className="empty"><p>Nothing saved yet.</p></div>}
      {rows && rows.length > 0 && (
        <ul className="card">
          {rows.map((m) => (
            <li key={m.id} className="fact">
              <span>{m.memory}</span>
              <button
                className="danger"
                disabled={state === "busy"}
                onClick={() => {
                  if (confirm("Delete this fact? Jarvis will forget it.")) act(() => removeMemory(m.id));
                }}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
