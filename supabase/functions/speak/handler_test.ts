// No network and no real credentials: both outside services are faked.
import { errorCode, handle } from "./handler.ts";

const TOKEN = "test-token-".padEnd(40, "x");
const config: Record<string, string> = {
  JARVIS_SPEAK_TOKEN: TOKEN,
  ELEVENLABS_API_KEY: "fake-key",
  ELEVENLABS_VOICE_ID: "voice",
  ELEVENLABS_MODEL_ID: "model",
  SUPABASE_URL: "http://db.test",
  SUPABASE_SERVICE_ROLE_KEY: "fake-service",
};

function fakes(allowed: unknown = true, dbStatus = 200, voiceStatus = 200) {
  const calls: string[] = [];
  const fetcher = ((url: string | URL | Request) => {
    const isDb = String(url).startsWith("http://db.test");
    calls.push(isDb ? "db" : "voice");
    return Promise.resolve(
      isDb
        ? Response.json(allowed, { status: dbStatus })
        : new Response("fake-key SECRET", { status: voiceStatus }),
    );
  }) as typeof fetch;
  return { calls, fetcher };
}

function post(body: string, headers: Record<string, string> = {}) {
  return new Request("http://local/speak", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      "Content-Type": "application/json",
      ...headers,
    },
    body,
  });
}

const hello = JSON.stringify({ text: "Good morning" });

function check(
  name: string,
  req: () => Request,
  status: number,
  calls: string,
  fake = fakes,
  env = config,
) {
  Deno.test(name, async () => {
    const f = fake();
    const res = await handle(req(), (n) => env[n], f.fetcher);
    const body = await res.text();
    if (res.status !== status) throw new Error(`status ${res.status}`);
    if (f.calls.join() !== calls) throw new Error(`calls ${f.calls}`);
    if (status !== 200 && body.includes("SECRET")) {
      throw new Error("provider body leaked");
    }
    if (status === 200 && res.headers.get("Content-Type") !== "audio/mpeg") {
      throw new Error("not audio");
    }
  });
}

check("returns audio", () => post(hello), 200, "db,voice");
check("rejects GET", () => new Request("http://local/speak"), 405, "");
check(
  "rejects a wrong token",
  () => post(hello, { Authorization: "Bearer nope" }),
  401,
  "",
);
check(
  "rejects a missing token",
  () => post(hello, { Authorization: "" }),
  401,
  "",
);
check(
  "rejects other content types",
  () => post(hello, { "Content-Type": "text/plain" }),
  415,
  "",
);
check("rejects bad JSON", () => post("{"), 400, "");
check("rejects null JSON", () => post("null"), 400, "");
check("rejects blank text", () => post('{"text":"  "}'), 400, "");
check(
  "rejects long text",
  () => post(JSON.stringify({ text: "a".repeat(1001) })),
  413,
  "",
);
check("stops at the limit", () => post(hello), 429, "db", () => fakes(false));
check(
  "stops if the counter fails",
  () => post(hello),
  503,
  "db",
  () => fakes(true, 500),
);
check(
  "hides provider errors",
  () => post(hello),
  502,
  "db,voice",
  () => fakes(true, 200, 401),
);
check("refuses a short server token", () => post(hello), 500, "", fakes, {
  ...config,
  JARVIS_SPEAK_TOKEN: "short",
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
