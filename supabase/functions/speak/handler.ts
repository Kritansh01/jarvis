// POST /functions/v1/speak  { "text": "..." }  ->  audio/mpeg
// Never log the text, a token or the API key here.
import { type Env, fail, serverConfig, userIdFor } from "../_shared/auth.ts";
import { limit, spokenReply, voiceConfig } from "../_shared/voice.ts";

export async function handle(
  req: Request,
  env: Env,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  if (req.method !== "POST") return fail(405, "Use POST");

  const server = serverConfig(env);
  const voice = voiceConfig(env);
  if (!server || !voice) {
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

  return await spokenReply(
    "speak",
    server,
    voice,
    env,
    userId,
    spoken,
    fetcher,
  );
}
