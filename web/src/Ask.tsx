import { type FormEvent, useEffect, useRef, useState } from "react";
import {
  ask,
  type Chat,
  loadChats,
  loadTurns,
  removeChat,
  saveProfile,
  speak,
  type Turn,
  unlockSound,
  updateChat,
} from "./api.ts";
import type { PageProps } from "./App.tsx";
import { SPEECH_LANG } from "./day.ts";
import { speakFree } from "./freeVoice.ts";
import { Icon } from "./Icon.tsx";
import { Memory } from "./Memory.tsx";
import { Suggestions } from "./Suggestions.tsx";

// Speech recognition of the browser. Not in TypeScript's own types, and not in every browser.
type Recognition = {
  lang: string;
  start(): void;
  abort(): void;
  onresult: (e: { results: { 0: { transcript: string } }[] }) => void;
  onerror: (e: { error: string }) => void;
  onend: () => void;
};
type RecognitionClass = new () => Recognition;
const w = window as unknown as Record<string, RecognitionClass | undefined>;
const SpeechInput = w.SpeechRecognition ?? w.webkitSpeechRecognition;

const EXAMPLES = [
  "What should I do now?",
  "Make me a daily routine for my job change",
  "Make me a weekly gym plan",
  "Let us review my day",
];

export function Ask({ profile, run }: PageProps) {
  const [chats, setChats] = useState<Chat[] | null>(null);
  const [chat, setChat] = useState<Chat | null>(null); // null: the start page, where a question starts a new chat
  const [memory, setMemory] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [asking, setAsking] = useState(""); // the question that is waiting for its answer
  const [question, setQuestion] = useState("");
  const [state, setState] = useState<"" | "loading" | "listening" | "thinking" | "speaking">("");
  const [error, setError] = useState("");
  const recognition = useRef<Recognition | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => () => recognition.current?.abort(), []);
  const allowed = profile.is_owner || profile.ai_consent;
  useEffect(() => {
    if (allowed) loadChats().then(setChats, (e) => setError((e as Error).message));
  }, [allowed]);
  useEffect(() => {
    if (turns.length || asking) end.current?.scrollIntoView({ block: "end" });
  }, [turns, asking]);

  async function open(next: Chat | null) {
    setError("");
    setQuestion("");
    setState(next ? "loading" : "");
    setTurns([]);
    setChat(next);
    if (!next) return window.scrollTo(0, 0);
    try {
      setTurns(await loadTurns(next.id));
    } catch (e) {
      setError((e as Error).message);
    }
    setState("");
  }

  // Renames, pins or deletes the open chat.
  async function change(action: () => Promise<void>, next: Chat | null) {
    setError("");
    try {
      await action();
      setChats(await loadChats());
      if (next) setChat(next);
      else await open(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function send(text: string) {
    const asked = text.trim();
    if (!asked) return setState("");
    setState("thinking");
    setError("");
    setAsking(asked);
    setQuestion("");
    try {
      const { answer, chat_id } = await ask(asked, chat?.id);
      const [rows, list] = await Promise.all([loadTurns(chat_id), loadChats()]);
      setTurns(rows);
      setChats(list);
      setChat(list.find((c) => c.id === chat_id) ?? null);
      setAsking("");
      setState("speaking");
      await say(answer);
    } catch (e) {
      setError((e as Error).message);
      setAsking("");
      setQuestion(asked);
    }
    setState("");
  }

  async function say(answer: string) {
    if (profile.premium_voice && profile.voice_approved) {
      try {
        return await speak(answer.slice(0, 1000));
      } catch { /* for example the daily limit: use the free voice instead */ }
    }
    await speakFree(answer, profile.briefing_language).catch(() => {}); // the answer is on the screen anyway
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    unlockSound();
    send(question);
  }

  function listen() {
    if (state === "listening") return recognition.current?.abort();
    unlockSound();
    setError("");
    setState("listening");
    const r = new SpeechInput!();
    recognition.current = r;
    let heard = "";
    let failed = false;
    r.lang = SPEECH_LANG[profile.briefing_language];
    r.onresult = (e) => heard = e.results[0][0].transcript;
    r.onerror = (e) => {
      failed = true;
      if (e.error === "aborted") return;
      setError(
        e.error === "no-speech"
          ? "I did not hear anything. Try again."
          : "The microphone did not work here. Tap the text box and use the microphone on your keyboard.",
      );
    };
    r.onend = () => {
      if (failed) return setState("");
      setQuestion(heard);
      send(heard);
    };
    r.start();
  }

  if (memory) return <Memory close={() => setMemory(false)} />;
  if (!allowed) {
    return (
      <>
        <header><h1>Ask Jarvis</h1></header>
        <div className="hero consent">
          <p className="hero-title">Before you start</p>
          <p>
            Your answers come from Google Gemini's free service. Jarvis sends it your chats, goals, routines,
            progress and saved facts. Google may use them to improve its products, and people at Google may read them.
          </p>
          <p>Do not write anything private or sensitive. You must be 18 or older.</p>
          <button className="primary" onClick={() => run(() => saveProfile(profile.user_id, { ai_consent: true }))}>
            I agree
          </button>
        </div>
      </>
    );
  }

  const busy = state !== "";
  const groups = [
    { label: "Pinned", list: (chats ?? []).filter((c) => c.pinned) },
    { label: "Recent", list: (chats ?? []).filter((c) => !c.pinned) },
  ];
  return (
    <>
      {chat
        ? (
          <>
            <button className="back" disabled={busy} onClick={() => open(null)}><Icon name="back" />All chats</button>
            <header><h1 className="chat-title">{chat.title}</h1></header>
            <div className="choices">
              <button
                disabled={busy}
                onClick={() => change(() => updateChat(chat.id, { pinned: !chat.pinned }), { ...chat, pinned: !chat.pinned })}
              >
                {chat.pinned ? "Unpin" : "Pin"}
              </button>
              <button
                disabled={busy}
                onClick={() => {
                  const title = prompt("Chat name", chat.title)?.trim().slice(0, 80);
                  if (title) change(() => updateChat(chat.id, { title }), { ...chat, title });
                }}
              >
                Rename
              </button>
              <button
                className="danger"
                disabled={busy}
                onClick={() => {
                  if (confirm(`Delete "${chat.title}"? Saved facts, routines and goals stay.`)) {
                    change(() => removeChat(chat.id), null);
                  }
                }}
              >
                Delete
              </button>
            </div>
          </>
        )
        : (
          <header className="row">
            <h1>Ask Jarvis</h1>
            <button onClick={() => setMemory(true)} disabled={busy}>About me</button>
          </header>
        )}
      {state === "loading" && <p className="muted">Loading...</p>}
      <div className="chat" aria-live="polite">
        {turns.map((t) => (
          <div key={t.id}>
            <p className="asked">{t.question}</p>
            <p className="answer">{t.answer}</p>
            {t.suggestions.length > 0 && !t.suggestions_done && (
              <Suggestions
                turnId={t.id}
                items={t.suggestions}
                timezone={profile.timezone}
                run={run}
                done={async () => setTurns(await loadTurns(chat!.id))}
              />
            )}
          </div>
        ))}
        {asking && (
          <div>
            <p className="asked">{asking}</p>
            <p className="answer muted">Thinking...</p>
          </div>
        )}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <form className="ask" onSubmit={submit}>
        <input
          aria-label="Your question"
          placeholder={state === "listening" ? "Listening..." : state === "thinking" ? "Thinking..." : chat ? "Message Jarvis" : "Start a new chat"}
          value={question}
          maxLength={4000}
          enterKeyHint="send"
          onChange={(e) => setQuestion(e.target.value)}
        />
        {SpeechInput && !question && (
          <button
            type="button"
            className={state === "listening" ? "primary round live" : "primary round"}
            aria-label={state === "listening" ? "Stop listening" : "Speak your question"}
            disabled={state !== "" && state !== "listening"}
            onClick={listen}
          >
            <Icon name="mic" />
          </button>
        )}
        {(!SpeechInput || question) && (
          <button className="primary round" aria-label="Send" disabled={state !== "" || !question.trim()}>
            <Icon name="send" />
          </button>
        )}
      </form>
      {profile.is_owner
        ? <p className="muted small">Answered by OpenAI. It can make mistakes.</p>
        : <p className="muted small">Answered by Google Gemini. It can make mistakes. Do not share private details.</p>}
      {!chat && !asking && (
        <>
          {groups.map(({ label, list }) =>
            list.length > 0 && (
              <section key={label}>
                <h2>{label}</h2>
                <ul className="card">
                  {list.map((c) => (
                    <li key={c.id}>
                      <button className="item chat-item" disabled={busy} onClick={() => open(c)}>
                        <span className="title">{c.title}</span>
                        <Icon name="next" />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )
          )}
          <h2>Try asking</h2>
          <div className="examples">
            {EXAMPLES.map((text) => (
              <button
                key={text}
                disabled={busy}
                onClick={() => {
                  unlockSound();
                  send(text);
                }}
              >
                {text}
              </button>
            ))}
          </div>
        </>
      )}
      <div ref={end} className="chat-end" />
    </>
  );
}
