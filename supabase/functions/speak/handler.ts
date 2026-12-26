// POST /functions/v1/speak  { "text": "..." }  ->  audio/mpeg
// Never log the text, the token or the API key here.

export type Env = (name: string) => string | undefined;

function fail(status: number, error: string): Response {
  return Response.json({ error }, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function limit(env: Env, name: string, fallback: number): number {
  const value = Number(env(name) || fallback);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

// Hashing first makes both sides the same length, so timing reveals nothing useful.
async function sameToken(given: string, expected: string): Promise<boolean> {
  const hash = async (s: string) =>
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
    );
  const [a, b] = await Promise.all([hash(given), hash(expected)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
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

  const token = env("JARVIS_SPEAK_TOKEN") ?? "";
  const apiKey = env("ELEVENLABS_API_KEY");
  const voiceId = env("ELEVENLABS_VOICE_ID");
  const modelId = env("ELEVENLABS_MODEL_ID");
  const dbUrl = env("SUPABASE_URL");
  const dbKey = env("SUPABASE_SERVICE_ROLE_KEY");
  if (
    token.length < 32 || !apiKey || !voiceId || !modelId || !dbUrl || !dbKey
  ) {
    console.error("speak: configuration is missing or the token is too short");
    return fail(500, "Server is not configured");
  }

  const given = (req.headers.get("Authorization") ?? "").match(
    /^Bearer (\S+)$/i,
  )?.[1];
  if (!given || !(await sameToken(given, token))) {
    return fail(401, "Unauthorized");
  }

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
    const res = await fetcher(`${dbUrl}/rest/v1/rpc/reserve_voice_chars`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: dbKey,
        Authorization: `Bearer ${dbKey}`,
      },
      body: JSON.stringify({
        p_chars: spoken.length,
        p_daily: limit(env, "SPEAK_DAILY_CHARS", 1500),
        p_monthly: limit(env, "SPEAK_MONTHLY_CHARS", 15000),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      console.error("speak: usage check failed with status", res.status);
      return fail(503, "Usage check failed");
    }
    if ((await res.json()) !== true) {
      return fail(429, "Voice limit reached");
    }
  } catch {
    console.error("speak: usage check unreachable");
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
