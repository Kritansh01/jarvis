// POST /functions/v1/speak  { "text": "..." }  ->  audio/mpeg
// Never log the text, a token or the API key here.
import {
  type Env,
  fail,
  rpc,
  serverConfig,
  userIdFor,
} from "../_shared/auth.ts";

function limit(env: Env, name: string, fallback: number): number {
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

export async function handle(
  req: Request,
  env: Env,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  if (req.method !== "POST") return fail(405, "Use POST");

  const server = serverConfig(env);
  const apiKey = env("ELEVENLABS_API_KEY");
  const voiceId = env("ELEVENLABS_VOICE_ID");
  const modelId = env("ELEVENLABS_MODEL_ID");
  if (!server || !apiKey || !voiceId || !modelId) {
    console.error("speak: configuration is missing");
    return fail(500, "Server is not configured");
  }

  let userId: string | null;
  try {
    userId = await userIdFor(req, server, fetcher);
  } catch (e) {
    console.error("speak: login check failed:", (e as Error).message);
    return fail(503, "Login check failed");
  }
  if (!userId) return fail(401, "Unauthorized");

  const type = (req.headers.get("Content-Type") ?? "").split(";")[0].trim();
  if (type.toLowerCase() !== "application/json") {
    return fail(415, "Content-Type must be application/json");
  }

  let text: unknown;
  try {
    text = (await req.json())?.text;
  } catch {
    return fail(400, "Invalid JSON");
  }
  if (typeof text !== "string" || !text.trim()) {
    return fail(400, "text must be a non-empty string");
  }
  const spoken = text.trim();
  const maxChars = limit(env, "SPEAK_MAX_CHARS", 1000);
  if (spoken.length > maxChars) {
    return fail(413, `text is longer than ${maxChars} characters`);
  }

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
    console.error("speak: usage check failed:", (e as Error).message);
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
        "speak: ElevenLabs returned status",
        res.status,
        await errorCode(res),
      );
      return fail(502, "Voice provider error");
    }
    return new Response(res.body, {
      headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" },
    });
  } catch {
    console.error("speak: ElevenLabs unreachable");
    return fail(502, "Voice provider error");
  }
}
