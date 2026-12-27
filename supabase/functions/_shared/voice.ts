// Turns text into speech with ElevenLabs, within the user's limits.
// Never log the text or the API key here.
import { type Env, fail, rpc, type Server } from "./auth.ts";

export type Voice = { apiKey: string; voiceId: string; modelId: string };

export function voiceConfig(env: Env): Voice | null {
  const apiKey = env("ELEVENLABS_API_KEY");
  const voiceId = env("ELEVENLABS_VOICE_ID");
  const modelId = env("ELEVENLABS_MODEL_ID");
  return apiKey && voiceId && modelId ? { apiKey, voiceId, modelId } : null;
}

export function limit(env: Env, name: string, fallback: number): number {
  const value = Number(env(name) || fallback);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

// Only a short code such as "invalid_api_key" may reach the logs, never the message.
export async function errorCode(res: Response): Promise<string> {
  try {
    const code = (await res.json())?.detail?.status;
    if (typeof code === "string" && /^[a-z_]{1,40}$/.test(code)) return code;
  } catch { /* not JSON */ }
  return "unknown";
}

// `caller` is the function's name, for the log.
export async function spokenReply(
  caller: string,
  server: Server,
  { apiKey, voiceId, modelId }: Voice,
  env: Env,
  userId: string,
  spoken: string,
  fetcher: typeof fetch,
): Promise<Response> {
  // Reserve quota first. If the counter cannot be read, stop rather than spend credits.
  // A reservation is kept even if ElevenLabs then fails, so the count can only be too high.
  try {
    const answer = await rpc(server, "reserve_voice_chars", {
      p_user_id: userId,
      p_chars: spoken.length,
      p_daily: limit(env, "SPEAK_DAILY_CHARS", 1500),
      p_monthly: limit(env, "SPEAK_MONTHLY_CHARS", 15000),
    }, fetcher);
    if (answer === "not_approved") return fail(403, "Voice is not approved");
    if (answer !== "ok") return fail(429, "Voice limit reached");
  } catch (e) {
    console.error(`${caller}: usage check failed:`, (e as Error).message);
    return fail(503, "Usage check failed");
  }

  try {
    const res = await fetcher(
      `https://api.elevenlabs.io/v1/text-to-speech/${
        encodeURIComponent(voiceId)
      }?output_format=mp3_44100_128`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "xi-api-key": apiKey },
        body: JSON.stringify({ text: spoken, model_id: modelId }),
        signal: AbortSignal.timeout(60_000),
      },
    );
    if (!res.ok) {
      console.error(
        `${caller}: ElevenLabs returned status`,
        res.status,
        await errorCode(res),
      );
      return fail(502, "Voice provider error");
    }
    return new Response(res.body, {
      headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" },
    });
  } catch {
    console.error(`${caller}: ElevenLabs unreachable`);
    return fail(502, "Voice provider error");
  }
}
