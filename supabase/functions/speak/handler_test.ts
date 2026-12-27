// No network and no real credentials: Supabase and ElevenLabs are faked.
import { errorCode } from "../_shared/voice.ts";
import { handle } from "./handler.ts";

const DEVICE = "jv_" + "a".repeat(64);
const SESSION = "header.payload.signature";
const USER = "00000000-0000-0000-0000-00000000000a";
const config: Record<string, string> = {
  ELEVENLABS_API_KEY: "fake-key",
  ELEVENLABS_VOICE_ID: "voice",
  ELEVENLABS_MODEL_ID: "model",
  SUPABASE_URL: "http://db.test",
  SUPABASE_SERVICE_ROLE_KEY: "fake-service",
};

type Reply = [body: unknown, status?: number];
type Replies = {
  device?: Reply;
  session?: Reply;
  quota?: Reply;
  voice?: Reply;
};

function fakes(replies: Replies) {
  const calls: string[] = [];
  const bodies: Record<string, string> = {};
  const fetcher = ((input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const name = url.endsWith("/device_token_user")
      ? "device"
      : url.endsWith("/auth/v1/user")
      ? "session"
      : url.endsWith("/reserve_voice_chars")
      ? "quota"
      : "voice";
    calls.push(name);
    bodies[name] = String(init?.body ?? "");
    const defaults: Required<Replies> = {
      device: [USER],
      session: [{ id: USER }],
      quota: ["ok"],
      voice: ["SECRET"],
    };
    const [body, status = 200] = replies[name] ?? defaults[name];
    return Promise.resolve(Response.json(body, { status }));
  }) as typeof fetch;
  return { calls, bodies, fetcher };
}

function post(body: string, headers: Record<string, string> = {}) {
  return new Request("http://local/speak", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${DEVICE}`,
      "Content-Type": "application/json",
      ...headers,
    },
    body,
  });
}

const hello = JSON.stringify({ text: "Good morning" });
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

function check(
  name: string,
  req: () => Request,
  status: number,
  calls: string,
  replies: Replies = {},
  env = config,
) {
  Deno.test(name, async () => {
    const f = fakes(replies);
    const res = await handle(req(), (n) => env[n], f.fetcher);
    const body = await res.text();
    if (res.status !== status) throw new Error(`status ${res.status}`);
    if (f.calls.join() !== calls) throw new Error(`calls ${f.calls}`);
    if (status !== 200 && body.includes("SECRET")) {
      throw new Error("provider body leaked");
    }
    if (status === 200) {
      if (res.headers.get("Content-Type") !== "audio/mpeg") {
        throw new Error("not audio");
      }
      if (JSON.parse(f.bodies.quota).p_user_id !== USER) {
        throw new Error("quota not charged to the user");
      }
    }
    if (f.bodies.device?.includes("jv_")) throw new Error("raw token sent");
  });
}

check(
  "device token returns audio",
  () => post(hello),
  200,
  "device,quota,voice",
);
check(
  "session returns audio",
  () => post(hello, bearer(SESSION)),
  200,
  "session,quota,voice",
);
check("rejects GET", () => new Request("http://local/speak"), 405, "");
check(
  "rejects a missing token",
  () => post(hello, { Authorization: "" }),
  401,
  "",
);
check("rejects a malformed token", () => post(hello, bearer("nope")), 401, "");
check(
  "rejects the old static token",
  () => post(hello, bearer("A".repeat(64))),
  401,
  "",
);
check(
  "rejects an unknown or revoked device token",
  () => post(hello),
  401,
  "device",
  { device: [null] },
);
check(
  "rejects an expired session",
  () => post(hello, bearer(SESSION)),
  401,
  "session",
  { session: [{}, 401] },
);
check(
  "rejects a session without a user",
  () => post(hello, bearer(SESSION)),
  401,
  "session",
  { session: [{}] },
);
check(
  "stops if device login cannot be checked",
  () => post(hello),
  503,
  "device",
  { device: [{}, 500] },
);
check(
  "stops if session login cannot be checked",
  () => post(hello, bearer(SESSION)),
  503,
  "session",
  { session: [{}, 500] },
);
check(
  "rejects other content types",
  () => post(hello, { "Content-Type": "text/plain" }),
  415,
  "device",
);
check("rejects bad JSON", () => post("{"), 400, "device");
check("rejects null JSON", () => post("null"), 400, "device");
check("rejects blank text", () => post('{"text":"  "}'), 400, "device");
check(
  "rejects long text",
  () => post(JSON.stringify({ text: "a".repeat(1001) })),
  413,
  "device",
);
check("stops at the limit", () => post(hello), 429, "device,quota", {
  quota: ["limit"],
});
check(
  "stops users without voice approval",
  () => post(hello),
  403,
  "device,quota",
  { quota: ["not_approved"] },
);
check("stops if the counter fails", () => post(hello), 503, "device,quota", {
  quota: [{}, 500],
});
check("hides provider errors", () => post(hello), 502, "device,quota,voice", {
  voice: ["fake-key SECRET", 401],
});
check("refuses to run without configuration", () => post(hello), 500, "", {}, {
  ...config,
  ELEVENLABS_API_KEY: "",
});

Deno.test("logs only a short provider code", async () => {
  const code = (status: unknown) =>
    errorCode(Response.json({ detail: { status, message: "SECRET" } }));
  if (await code("invalid_api_key") !== "invalid_api_key") {
    throw new Error("code lost");
  }
  if (await code("key SECRET 123") !== "unknown") throw new Error("leaked");
  if (await errorCode(new Response("SECRET")) !== "unknown") {
    throw new Error("leaked");
  }
});
