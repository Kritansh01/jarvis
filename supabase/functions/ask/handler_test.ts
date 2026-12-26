// No network and no real credentials: Supabase and both AI providers are faked.
import { handle } from "./handler.ts";

const USER = "00000000-0000-0000-0000-00000000000a";
const config: Record<string, string> = {
  OPENAI_API_KEY: "fake-openai",
  GEMINI_API_KEY: "fake-gemini",
  SUPABASE_URL: "http://db.test",
  SUPABASE_SERVICE_ROLE_KEY: "fake-service",
};
const started = (is_owner: boolean) => ({
  status: "ok",
  is_owner,
  language: "hinglish",
  data: { routines: [{ title: "Sample walk" }] },
});
const OPENAI = {
  output: [{ type: "reasoning" }, {
    type: "message",
    content: [{ type: "output_text", text: "From OpenAI" }],
  }],
};
const GEMINI = {
  steps: [{ type: "thought" }, {
    type: "model_output",
    content: [{ type: "text", text: "From Gemini" }],
  }],
};

type Reply = [body: unknown, status?: number];
type Name = "login" | "start" | "openai" | "gemini";

async function ask(
  body: unknown,
  replies: Partial<Record<Name, Reply>> = {},
  env = config,
) {
  const calls: string[] = [];
  const sent: Record<string, { body: string; headers: Headers }> = {};
  const fetcher = ((input: string, init?: RequestInit) => {
    const name: Name = input.endsWith("/auth/v1/user")
      ? "login"
      : input.endsWith("/start_question")
      ? "start"
      : input.startsWith("https://api.openai.com/")
      ? "openai"
      : "gemini";
    calls.push(name);
    sent[name] = {
      body: String(init?.body ?? ""),
      headers: new Headers(init?.headers),
    };
    const defaults: Record<Name, Reply> = {
      login: [{ id: USER }],
      start: [started(true)],
      openai: [OPENAI],
      gemini: [GEMINI],
    };
    const [reply, status = 200] = replies[name] ?? defaults[name];
    return Promise.resolve(Response.json(reply, { status }));
  }) as typeof fetch;
  const res = await handle(
    new Request("http://local/ask", {
      method: "POST",
      headers: { Authorization: "Bearer a.b.c" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    (n) => env[n],
    fetcher,
  );
  return { status: res.status, text: await res.text(), calls, sent };
}

function equal(actual: unknown, expected: unknown) {
  if (actual !== expected) throw new Error(`got ${actual}, not ${expected}`);
}
const q = { question: "What is left today?" };

Deno.test("the owner's question goes to OpenAI only, and is not stored", async () => {
  const r = await ask({
    ...q,
    history: [{ question: "Hi", answer: "Hello" }],
  });
  equal(r.text, '{"answer":"From OpenAI"}');
  equal(r.calls.join(), "login,start,openai");
  equal(r.sent.openai.headers.get("Authorization"), "Bearer fake-openai");
  const body = JSON.parse(r.sent.openai.body);
  equal(body.store, false);
  equal(body.input, "User: Hi\nJarvis: Hello\n\nUser: What is left today?");
  equal(body.instructions.includes("Sample walk"), true);
  equal(body.instructions.includes("Hinglish"), true);
  equal(JSON.parse(r.sent.start.body).p_user_id, USER);
});

Deno.test("everyone else's question goes to Gemini only", async () => {
  const r = await ask(q, { start: [started(false)] });
  equal(r.text, '{"answer":"From Gemini"}');
  equal(r.calls.join(), "login,start,gemini");
  equal(r.sent.gemini.headers.get("x-goog-api-key"), "fake-gemini");
  equal(JSON.parse(r.sent.gemini.body).store, false);
});

const refused: [
  string,
  unknown,
  number,
  string,
  Partial<Record<Name, Reply>>,
][] = [
  ["a wrong login", q, 401, "login", { login: [{}, 401] }],
  ["bad JSON", "{", 400, "login", {}],
  ["a blank question", { question: "  " }, 400, "login", {}],
  ["a long question", { question: "a".repeat(1001) }, 413, "login", {}],
  ["a bad history", { ...q, history: [{}] }, 400, "login", {}],
  [
    "a long history",
    {
      ...q,
      history: Array(7).fill({ question: "a", answer: "b" }),
    },
    400,
    "login",
    {},
  ],
  ["no consent", q, 403, "login,start", { start: [{ status: "consent" }] }],
  ["the daily limit", q, 429, "login,start", {
    start: [{ status: "limit" }],
  }],
  ["a failed counter", q, 503, "login,start", { start: [{}, 500] }],
  ["a provider error", q, 502, "login,start,openai", {
    openai: [{ error: { code: "x", message: "SECRET fake-openai" } }, 429],
  }],
  ["an empty answer", q, 502, "login,start,openai", {
    openai: [{ output: [] }],
  }],
];
for (const [name, body, status, calls, replies] of refused) {
  Deno.test(`ask stops at ${name}`, async () => {
    const r = await ask(body, replies);
    equal(r.status, status);
    equal(r.calls.join(), calls);
    equal(/SECRET|fake-/.test(r.text), false);
  });
}

Deno.test("a missing key never falls back to the other provider", async () => {
  const r = await ask(q, {}, { ...config, OPENAI_API_KEY: "" });
  equal(r.status, 501);
  equal(r.calls.join(), "login,start");
});
