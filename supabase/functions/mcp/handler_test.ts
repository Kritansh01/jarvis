// No network and no real credentials: Supabase is faked.
import { userIdFor } from "../_shared/auth.ts";
import { handle } from "./handler.ts";

const USER = "00000000-0000-0000-0000-00000000000a";
const ID = "00000000-0000-0000-0000-0000000000c1";
const env = (n: string) =>
  ({ SUPABASE_URL: "http://db.test", SUPABASE_SERVICE_ROLE_KEY: "fake-key" })[
    n
  ];
const token = (claims: object) => `a.${btoa(JSON.stringify(claims))}.c`;
const APP = token({ sub: USER, client_id: "chatgpt" });
const SESSION = token({ sub: USER });

async function call(
  method: string,
  params: unknown = {},
  { bearer = APP, saved = [{ added: 1 }], ...more }: {
    bearer?: string;
    saved?: [unknown, number?];
    id?: number;
  } = {},
) {
  const sent: string[] = [];
  const fetcher = ((url: string, init?: RequestInit) => {
    if (url.endsWith("/auth/v1/user")) {
      return Promise.resolve(Response.json({ id: USER }));
    }
    if (!url.endsWith("/app_tool")) throw new Error(url);
    sent.push(String(init?.body));
    return Promise.resolve(
      Response.json(saved[0], { status: saved[1] ?? 200 }),
    );
  }) as typeof fetch;
  const res = await handle(
    new Request("http://local/mcp", {
      method: "POST",
      headers: { Authorization: `Bearer ${bearer}` },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params, ...more }),
    }),
    env,
    fetcher,
  );
  const text = await res.text();
  return { res, sent, body: text ? JSON.parse(text) : null };
}
const use = (name: string, args: unknown, saved?: [unknown, number?]) =>
  call("tools/call", { name, arguments: args }, saved ? { saved } : {});

function equal(actual: unknown, expected: unknown) {
  const [a, b] = [JSON.stringify(actual), JSON.stringify(expected)];
  if (a !== b) throw new Error(`got ${a}, not ${b}`);
}

Deno.test("mcp: tells ChatGPT where to log in", async () => {
  const none = await handle(
    new Request("http://local/mcp", { method: "POST" }),
    env,
  );
  equal(none.status, 401);
  const url = none.headers.get("WWW-Authenticate")!.match(
    /resource_metadata="([^"]+)"/,
  )![1];
  equal(
    url,
    "http://db.test/functions/v1/mcp/.well-known/oauth-protected-resource",
  );
  const meta = await handle(new Request(url), env);
  const body = await meta.json();
  equal(body.resource, "http://db.test/functions/v1/mcp");
  equal(body.authorization_servers, ["http://db.test/auth/v1"]);
});

Deno.test("mcp: app tokens work only here, and other tokens never do", async () => {
  equal((await call("ping")).res.status, 200);
  equal((await call("ping", {}, { bearer: SESSION })).res.status, 401);
  equal(
    (await call("ping", {}, { bearer: "jv_" + "a".repeat(64) })).res.status,
    401,
  );
  const server = { url: "http://db.test", key: "k" };
  const login =
    (() => Promise.resolve(Response.json({ id: USER }))) as typeof fetch;
  const as = (t: string) =>
    userIdFor(
      new Request("http://local/ask", {
        headers: { Authorization: `Bearer ${t}` },
      }),
      server,
      login,
    );
  equal(await as(APP), null); // speak and ask cost money
  equal(await as(SESSION), USER);
});

Deno.test("mcp: start, tool list and notifications", async () => {
  const start = await call("initialize", { protocolVersion: "2025-06-18" });
  equal(start.body.result.protocolVersion, "2025-06-18");
  const { tools } = (await call("tools/list")).body.result;
  equal(tools.map((t: { name: string }) => t.name), [
    "get_plan",
    "save_plan",
    "change_routine",
    "mark_done",
    "remember",
  ]);
  const note = await call("notifications/initialized", {}, { id: undefined });
  equal(note.res.status, 202);
  equal((await call("nope")).body.error.code, -32601);
  equal((await use("drop_table", {})).body.error.code, -32602);
});

Deno.test("mcp: a plan is checked and saved for the logged-in user", async () => {
  const r = await use("save_plan", {
    routines: [{ title: " Java ", time: "20:00", days: [5, 1, 1] }],
    goals: [{ title: "New job" }],
    p_user_id: "someone else",
  });
  equal(r.body.result, {
    content: [{ type: "text", text: '{"added":1}' }],
    isError: false,
  });
  const sent = JSON.parse(r.sent[0]);
  equal(sent.p_user_id, USER);
  equal(sent.p_args.items[1], {
    type: "routine",
    title: "Java",
    time: "20:00",
    days: [1, 5],
  });
});

const wrong: [string, unknown][] = [
  ["save_plan", {}],
  ["save_plan", {
    routines: [{ title: "ok", time: "20:00", days: [1] }, {
      title: "bad",
      time: "25:00",
      days: [1],
    }],
  }],
  ["change_routine", { id: "1", title: "x" }],
  ["change_routine", { id: ID }],
  ["change_routine", { id: ID, time: "7" }],
  ["change_routine", { id: ID, title: " " }],
  ["mark_done", { id: ID, done: "yes" }],
  ["remember", { facts: ["", 5] }],
];
for (const [name, args] of wrong) {
  Deno.test(`mcp: ${name} refuses ${JSON.stringify(args)}`, async () => {
    const r = await use(name, args);
    equal(r.body.result.isError, true);
    equal(r.sent.length, 0);
  });
}

Deno.test("mcp: sends only the changes, and reports failures", async () => {
  const r = await use("change_routine", { id: ID, time: "07:00" });
  equal(JSON.parse(r.sent[0]).p_args, { id: ID, time: "07:00" });
  const gone = await use("mark_done", { id: ID, done: true }, [{
    found: false,
  }]);
  equal(gone.body.result.isError, true);
  const failed = await use("remember", { facts: ["a"] }, [
    { message: "SECRET" },
    500,
  ]);
  equal(failed.body.result.isError, true);
  equal(JSON.stringify(failed.body).includes("SECRET"), false);
});
