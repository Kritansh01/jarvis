// GET /functions/v1/briefing  ->  today's briefing as audio/mpeg (ElevenLabs credits)
// GET /functions/v1/briefing?text=1  ->  the same as text, for the iPhone's own free voice
// For the iPhone Shortcut, with a key made in the app: "Authorization: Bearer jv_...".
// Never log the text or the key here.
import {
  deviceHash,
  type Env,
  fail,
  rpc,
  serverConfig,
} from "../_shared/auth.ts";
import { spokenReply, voiceConfig } from "../_shared/voice.ts";
import {
  activeGoals,
  briefing,
  type Goal,
  type Language,
  type Routine,
  routinesFor,
} from "../../../web/src/day.ts";

type Data = {
  user_id: string;
  name: string | null;
  language: Language;
  enabled: boolean;
  date: string;
  time: string;
  routines: Routine[];
  goals: Goal[];
  done: string[];
};

export async function handle(
  req: Request,
  env: Env,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  if (req.method !== "GET" && req.method !== "POST") {
    return fail(405, "Use GET");
  }
  const server = serverConfig(env);
  const voice = voiceConfig(env);
  if (!server || !voice) {
    console.error("briefing: configuration is missing");
    return fail(500, "Server is not configured");
  }

  const p_hash = await deviceHash(req);
  if (!p_hash) return fail(401, "Unauthorized");
  let data: Data | null;
  try {
    data = await rpc(server, "briefing_data", { p_hash }, fetcher) as
      | Data
      | null;
  } catch (e) {
    console.error("briefing: could not load:", (e as Error).message);
    return fail(503, "Could not load the briefing");
  }
  if (!data) return fail(401, "Unauthorized");
  if (!data.enabled) return fail(403, "The briefing is switched off");

  const text = briefing(
    data.language,
    data.name,
    data.date,
    data.time,
    routinesFor(data.date, data.routines),
    activeGoals(data.goals),
    new Set(data.done),
  );
  if (new URL(req.url).searchParams.has("text")) {
    return new Response(text, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }
  return await spokenReply(
    "briefing",
    server,
    voice,
    env,
    data.user_id,
    text,
    fetcher,
  );
}
