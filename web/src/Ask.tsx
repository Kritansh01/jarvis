import { type FormEvent, useEffect, useRef, useState } from "react";
import { ask, saveProfile, speak, type Turn, unlockSound } from "./api.ts";
import type { PageProps } from "./App.tsx";
import { SPEECH_LANG } from "./day.ts";
import { speakFree } from "./freeVoice.ts";
import { Icon } from "./Icon.tsx";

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

const EXAMPLES = ["What is left for today?", "How did I do this week?", "Which goal should I work on now?"];

export function Ask({ profile, run }: PageProps) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState("");
  const [state, setState] = useState<"" | "listening" | "thinking" | "speaking">("");
  const [error, setError] = useState("");
  const recognition = useRef<Recognition | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => () => recognition.current?.abort(), []);
  useEffect(() => {
    if (turns.length) end.current?.scrollIntoView({ block: "end" });
  }, [turns]);

  async function send(text: string) {
    const asked = text.trim();
    if (!asked) return setState("");
    setState("thinking");
    setError("");
    try {
      const answer = await ask(asked, turns.slice(-6));
      setTurns((old) => [...old, { question: asked, answer }]);
      setQuestion("");
      setState("speaking");
      await say(answer);
    } catch (e) {
      setError((e as Error).message);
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

  if (!profile.is_owner && !profile.ai_consent) {
    return (
      <>
        <header><h1>Ask Jarvis</h1></header>
        <div className="hero consent">
          <p className="hero-title">Before you start</p>
          <p>
            Your answers come from Google Gemini's free service. Jarvis sends it your questions, goals, routines and
            progress. Google may use them to improve its products, and people at Google may read them.
          </p>
          <p>Do not write anything private or sensitive. You must be 18 or older.</p>
          <button className="primary" onClick={() => run(() => saveProfile(profile.user_id, { ai_consent: true }))}>
            I agree
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <header><h1>Ask Jarvis</h1></header>
      {!turns.length && (
        <div className="examples">
          <p className="muted">Ask about your routines and goals, or anything else.</p>
          {EXAMPLES.map((text) => (
            <button
              key={text}
              disabled={state !== ""}
              onClick={() => {
                unlockSound();
                send(text);
              }}
            >
              {text}
            </button>
          ))}
        </div>
      )}
      <div className="chat" aria-live="polite">
        {turns.map((t, i) => (
          <div key={i}>
            <p className="asked">{t.question}</p>
            <p className="answer">{t.answer}</p>
          </div>
        ))}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <form className="ask" onSubmit={submit}>
        <input
          aria-label="Your question"
          placeholder={state === "listening" ? "Listening..." : state === "thinking" ? "Thinking..." : "Type a question"}
          value={question}
          maxLength={1000}
          enterKeyHint="send"
          onChange={(e) => setQuestion(e.target.value)}
        />
        {SpeechInput && !question && (
          <button
            type="button"
            className={state === "listening" ? "primary round live" : "primary round"}
            aria-label={state === "listening" ? "Stop listening" : "Speak your question"}
            disabled={state === "thinking" || state === "speaking"}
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
      <div ref={end} />
    </>
  );
}
