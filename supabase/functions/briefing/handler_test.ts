// No network and no real credentials: Supabase and ElevenLabs are faked.
import { handle } from "./handler.ts";

const USER = "00000000-0000-0000-0000-00000000000a";
const KEY = "jv_" + "a".repeat(64);
const config: Record<string, string> = {
  ELEVENLABS_API_KEY: "fake-key",
  ELEVENLABS_VOICE_ID: "voice",
  ELEVENLABS_MODEL_ID: "model",
  SUPABASE_URL: "http://db.test",
  SUPABASE_SERVICE_ROLE_KEY: "fake-service",
};
const data = {
  user_id: USER,
  name: "Sample",
  language: "english",
  enabled: true,
  date: "2026-12-28",
  time: "07:00",
  routines: [
    {
      id: "r1",
      title: "Gym",
      local_time: "07:30:00",
      repeat_days: [1],
      is_active: true,
    },
    {
      id: "r2",
      title: "Sunday run",
      local_time: "08:00:00",
      repeat_days: [7],
      is_active: true,
    },
  ],
  goals: [],
  done: [],
};
const TEXT =
  "Good morning Sample! Today is Monday, 28 December. You have 1 routine left today: Gym at 7:30 AM.";

type Reply = [body: unknown, status?: number];
type Name = "data" | "quota" | "voice";

async function get(
  replies: Partial<Record<Name, Reply>> = {},
  { query = "", bearer = KEY, method = "GET" } = {},
) {
  const calls: string[] = [];
  const sent: Record<string, string> = {};
  const fetcher = ((url: string, init?: RequestInit) => {
    const name: Name = url.endsWith("/briefing_data")
      ? "data"
      : url.endsWith("/reserve_voice_chars")
      ? "quota"
      : "voice";
    calls.push(name);
    sent[name] = String(init?.body);
    const defaults: Record<Name, Reply> = {
      data: [data],
      quota: ["ok"],
      voice: ["audio"],
    };
    const [body, status = 200] = replies[name] ?? defaults[name];
    return Promise.resolve(Response.json(body, { status }));
  }) as typeof fetch;
  const res = await handle(
    new Request(`http://local/briefing${query}`, {
      method,
      headers: { Authorization: `Bearer ${bearer}` },
    }),
    (n) => config[n],
    fetcher,
  );
  return { res, text: await res.text(), calls: calls.join(), sent };
}

function equal(actual: unknown, expected: unknown) {
  if (actual !== expected) throw new Error(`got ${actual}, not ${expected}`);
}

Deno.test("briefing: speaks only today's saved data", async () => {
  const r = await get();
  equal(r.res.status, 200);
  equal(r.res.headers.get("Content-Type"), "audio/mpeg");
  equal(r.calls, "data,quota,voice");
  equal(JSON.parse(r.sent.voice).text, TEXT);
  equal(JSON.parse(r.sent.quota).p_user_id, USER);
  equal(r.sent.data.includes("jv_"), false); // only the hash
});

Deno.test("briefing: as text it uses no voice credits", async () => {
  const r = await get({}, { query: "?text=1" });
  equal(r.text, TEXT);
  equal(r.calls, "data");
});

const refused: [
  string,
  number,
  string,
  Partial<Record<Name, Reply>>,
  object?,
][] = [
  ["a login token", 401, "", {}, { bearer: "a.b.c" }],
  ["an unknown key", 401, "data", { data: [null] }],
  ["a switched-off briefing", 403, "data", {
    data: [{ ...data, enabled: false }],
  }],
  ["a database failure", 503, "data", { data: [{}, 500] }],
  ["the voice limit", 429, "data,quota", { quota: ["limit"] }],
  ["a user without voice", 403, "data,quota", { quota: ["not_approved"] }],
  ["a voice failure", 502, "data,quota,voice", { voice: ["SECRET", 500] }],
  ["another method", 405, "", {}, { method: "DELETE" }],
];
for (const [name, status, calls, replies, options] of refused) {
  Deno.test(`briefing stops at ${name}`, async () => {
    const r = await get(replies, options);
    equal(r.res.status, status);
    equal(r.calls, calls);
    equal(r.text.includes("SECRET"), false);
  });
}
