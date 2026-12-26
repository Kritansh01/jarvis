import { createClient } from "@supabase/supabase-js";
import type { Goal, Profile, Progress, Routine } from "./day.ts";

// Both values are meant to be public. What protects the data is the login plus the
// Row Level Security rules in the database. Never put a secret key in this folder.
const API = import.meta.env.VITE_SUPABASE_URL ?? "https://bubwrjrgildozbfuozxw.supabase.co";
const KEY = import.meta.env.VITE_SUPABASE_KEY ?? "sb_publishable_LiRq_wFUslbH36reM3JXxQ_vYZqob4u";

export const supabase = createClient(API, KEY, { auth: { detectSessionInUrl: false } });

function unwrap<T>({ data, error }: { data: T | null; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  return data as T;
}

export type VoiceRequest = { user_id: string; email: string; display_name: string | null; approved: boolean };
export type Everything = {
  profile: Profile;
  goals: Goal[];
  routines: Routine[];
  voiceRequests: VoiceRequest[]; // always empty, except for the owner
};

export async function loadEverything(): Promise<Everything> {
  const [profile, goals, routines, voiceRequests] = await Promise.all([
    supabase.from("profiles").select("*").single(),
    supabase.from("goals").select("*").order("created_at"),
    supabase.from("routines").select("*").order("local_time"),
    supabase.rpc("voice_requests"),
  ]);
  return {
    profile: unwrap(profile),
    goals: unwrap(goals),
    routines: unwrap(routines),
    voiceRequests: unwrap(voiceRequests),
  };
}

export async function loadProgress(date: string): Promise<Progress[]> {
  return unwrap(
    await supabase.from("daily_progress").select("goal_id, routine_id, completed").eq("progress_date", date),
  );
}

export async function setDone(
  userId: string,
  date: string,
  kind: "goal_id" | "routine_id",
  id: string,
  completed: boolean,
) {
  unwrap(
    await supabase.from("daily_progress").upsert(
      { user_id: userId, progress_date: date, [kind]: id, completed },
      { onConflict: `user_id,progress_date,${kind}` },
    ),
  );
}

export async function save(table: "goals" | "routines", id: string | null, values: object) {
  unwrap(
    id ? await supabase.from(table).update(values).eq("id", id) : await supabase.from(table).insert(values),
  );
}

export async function remove(table: "goals" | "routines", id: string) {
  unwrap(await supabase.from(table).delete().eq("id", id));
}

export async function saveProfile(userId: string, values: Partial<Profile>) {
  unwrap(await supabase.from("profiles").update(values).eq("user_id", userId));
}

// Owner only; the database checks it.
export async function setVoiceAccess(userId: string, approved: boolean) {
  unwrap(await supabase.rpc("set_voice_access", { p_user_id: userId, p_approved: approved }));
}

async function callFunction(name: string, body: object): Promise<Response> {
  const { data } = await supabase.auth.getSession();
  return fetch(`${API}/functions/v1/${name}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${data.session?.access_token ?? ""}`,
    },
    body: JSON.stringify(body),
  });
}

export type Turn = { question: string; answer: string };
const ASK_ERRORS: Record<number, string> = {
  401: "Your login has expired. Log out and log in again.",
  429: "You have asked all your questions for today. Try again tomorrow.",
  501: "Ask Jarvis is not set up yet.",
  502: "The AI service did not answer. Try again in a minute.",
};

export async function ask(question: string, history: Turn[]): Promise<string> {
  const res = await callFunction("ask", { question, history });
  if (!res.ok) throw new Error(ASK_ERRORS[res.status] ?? `Could not get an answer (${res.status}).`);
  return (await res.json()).answer;
}

const SPEAK_ERRORS: Record<number, string> = {
  401: "Your login has expired. Log out and log in again.",
  403: "Your voice access is waiting for approval.",
  429: "The voice limit has been reached. Try again tomorrow.",
  502: "The voice service did not respond. Try again in a minute.",
};

// 0.1 second of silence as a WAV file.
function silence(): string {
  const samples = 800;
  const view = new DataView(new ArrayBuffer(44 + samples));
  const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, 8000, true);
  view.setUint32(28, 8000, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true); // 8 bit, where 128 is silent
  text(36, "data");
  view.setUint32(40, samples, true);
  new Uint8Array(view.buffer, 44).fill(128);
  return URL.createObjectURL(new Blob([view.buffer], { type: "audio/wav" }));
}

const player = new Audio();

// iOS plays sound only when it starts inside a tap. Playing silence in the tap lets the same
// player, and the device voice, speak later, after an answer has arrived.
export function unlockSound() {
  player.src = silence();
  player.play().catch(() => {});
  if ("speechSynthesis" in window) speechSynthesis.speak(new SpeechSynthesisUtterance(""));
}

// The ElevenLabs voice. Resolves when Jarvis has finished speaking.
export async function speak(text: string): Promise<void> {
  unlockSound();
  const res = await callFunction("speak", { text });
  if (!res.ok) throw new Error(SPEAK_ERRORS[res.status] ?? `Could not create the audio (${res.status}).`);

  const url = URL.createObjectURL(await res.blob());
  player.src = url;
  await player.play();
  await new Promise<void>((resolve) => {
    player.onended = player.onpause = player.onerror = () => resolve();
  });
  URL.revokeObjectURL(url);
}
