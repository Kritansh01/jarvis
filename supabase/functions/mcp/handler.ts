// /functions/v1/mcp: the tools a user's own ChatGPT can use in Jarvis (Model Context Protocol,
// stateless, JSON replies). ChatGPT logs in with OAuth; the web app shows the permission page.
// Never log arguments, results or tokens here.
import { type Env, rpc, serverConfig, userIdFor } from "../_shared/auth.ts";
import { readGoal, readRoutine } from "../ask/reply.ts";

const METADATA = "/.well-known/oauth-protected-resource";
const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];
const MAX_BODY = 100_000;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const TIME = {
  type: "string",
  pattern: "^([01][0-9]|2[0-3]):[0-5][0-9]$",
  description: "24-hour local time, for example 07:30",
};
const DAYS = {
  type: "array",
  items: { type: "integer", minimum: 1, maximum: 7 },
  minItems: 1,
  description: "1 is Monday, 7 is Sunday",
};
const ID = { type: "string", description: "The id from get_plan" };

function tool(
  name: string,
  title: string,
  description: string,
  properties: Record<string, unknown>,
  required: string[],
  hints: { readOnlyHint?: boolean; destructiveHint?: boolean },
) {
  const securitySchemes = [{ type: "oauth2", scopes: ["email"] }];
  return {
    name,
    title,
    description,
    inputSchema: {
      type: "object",
      properties,
      required,
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      openWorldHint: false,
      ...hints,
    },
    securitySchemes,
    _meta: { securitySchemes },
  };
}

const TOOLS = [
  tool(
    "get_plan",
    "Read routines and goals",
    "Use this to see the user's routines and goals in Jarvis, what is done today, and their local time. Call it before you plan the day, change something or save a new plan.",
    {},
    [],
    { readOnlyHint: true },
  ),
  tool(
    "save_plan",
    "Add routines and goals",
    "Use this when the user wants a routine, plan or goal saved in Jarvis. Show them the plan first and save it after they agree. Saves all or nothing.",
    {
      routines: {
        type: "array",
        maxItems: 20,
        items: {
          type: "object",
          properties: {
            title: {
              type: "string",
              maxLength: 200,
              description:
                "What to do, for example: Gym, chest and triceps, 45 min",
            },
            time: TIME,
            days: DAYS,
          },
          required: ["title", "time", "days"],
          additionalProperties: false,
        },
      },
      goals: {
        type: "array",
        maxItems: 10,
        items: {
          type: "object",
          properties: {
            title: { type: "string", maxLength: 200 },
            description: { type: "string", maxLength: 2000 },
            target_date: { type: "string", description: "YYYY-MM-DD" },
            priority: {
              type: "integer",
              minimum: 1,
              maximum: 5,
              description: "1 matters most",
            },
          },
          required: ["title"],
          additionalProperties: false,
        },
      },
    },
    [],
    {},
  ),
  tool(
    "change_routine",
    "Change a routine",
    "Use this to change the title, time or days of one routine, or to switch it off or on. Send only what changes. Nothing can be deleted from here.",
    {
      id: ID,
      title: { type: "string", maxLength: 200 },
      time: TIME,
      days: DAYS,
      on: { type: "boolean" },
    },
    ["id"],
    { destructiveHint: true },
  ),
  tool(
    "mark_done",
    "Mark as done today",
    "Use this when the user says they did, or did not do, a routine or worked on a goal today.",
    { id: ID, done: { type: "boolean" } },
    ["id", "done"],
    {},
  ),
  tool(
    "remember",
    "Save facts about the user",
    "Use this when the user asks you to tell Jarvis something about them. Short, lasting facts, one per item. Never passwords, or card or ID numbers.",
    {
      facts: {
        type: "array",
        minItems: 1,
        maxItems: 50,
        items: { type: "string", maxLength: 500 },
      },
    },
    ["facts"],
    {},
  ),
];

const INSTRUCTIONS =
  "Jarvis is the user's own app for routines, goals and daily progress. Read get_plan before you plan or change anything. Show a new plan and get a yes before you save it. Never say something is saved unless the tool said so. Jarvis cannot ring alarms.";

// Checks the arguments. Returns them ready for the database, or a message for the AI.
// deno-lint-ignore no-explicit-any
function readArgs(name: string, args: any): Record<string, unknown> | string {
  if (name === "get_plan") return {};
  if (name === "save_plan") {
    const routines = args.routines ?? [];
    const goals = args.goals ?? [];
    if (!Array.isArray(routines) || !Array.isArray(goals)) {
      return "routines and goals must be lists.";
    }
    const items = [...goals.map(readGoal), ...routines.map(readRoutine)];
    if (!items.length || items.length > 30) return "Send 1 to 30 items.";
    if (items.includes(null)) {
      return "Nothing was saved: an item has a missing title, a wrong time or no days.";
    }
    return { items };
  }
  if (name === "remember") {
    const facts = Array.isArray(args.facts)
      ? args.facts.filter((f: unknown) => typeof f === "string" && f.trim())
        .map((f: string) => f.trim().slice(0, 500))
      : [];
    return facts.length && facts.length <= 50
      ? { facts }
      : "Send 1 to 50 facts.";
  }
  if (typeof args.id !== "string" || !UUID.test(args.id)) {
    return "The id is wrong. Take it from get_plan.";
  }
  if (name === "mark_done") {
    return typeof args.done === "boolean"
      ? { id: args.id, done: args.done }
      : "done must be true or false.";
  }
  // change_routine: fill the gaps so that the same check as for a new routine applies.
  const checked = readRoutine({
    title: args.title ?? "x",
    time: args.time ?? "00:00",
    days: args.days ?? [1],
  });
  if (!checked || (args.on !== undefined && typeof args.on !== "boolean")) {
    return "Nothing was changed: the title, time, days or on is wrong.";
  }
  const changes: Record<string, unknown> = { id: args.id };
  if (args.title !== undefined) changes.title = checked.title;
  if (args.time !== undefined) changes.time = checked.time;
  if (args.days !== undefined) changes.days = checked.days;
  if (args.on !== undefined) changes.on = args.on;
  return Object.keys(changes).length > 1 ? changes : "Say what to change.";
}

const json = (body: unknown, status = 200, headers = {}) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
const content = (text: string, isError = false) => ({
  content: [{ type: "text", text }],
  isError,
});

export async function handle(
  req: Request,
  env: Env,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  const server = serverConfig(env);
  if (!server) {
    console.error("mcp: configuration is missing");
    return json({ error: "Server is not configured" }, 500);
  }
  const resource = `${server.url}/functions/v1/mcp`;
  if (req.method === "GET" && new URL(req.url).pathname.endsWith(METADATA)) {
    return json({
      resource,
      authorization_servers: [`${server.url}/auth/v1`],
      scopes_supported: ["email"],
      bearer_methods_supported: ["header"],
    });
  }

  let userId: string | null;
  try {
    userId = await userIdFor(req, server, fetcher, true);
  } catch (e) {
    console.error("mcp: login check failed:", (e as Error).message);
    return json({ error: "Login check failed" }, 503);
  }
  if (!userId) {
    return json({ error: "Unauthorized" }, 401, {
      "WWW-Authenticate":
        `Bearer resource_metadata="${resource}${METADATA}", scope="email"`,
    });
  }
  // No server-sent stream and no sessions, so POST is all there is.
  if (req.method !== "POST") {
    return json({ error: "Use POST" }, 405, { Allow: "POST" });
  }

  // deno-lint-ignore no-explicit-any
  let call: any;
  try {
    const text = await req.text();
    if (text.length > MAX_BODY) return json({ error: "Too long" }, 413);
    call = JSON.parse(text);
  } catch {
    call = null;
  }
  const rpcError = (code: number, message: string, status = 200) =>
    json(
      { jsonrpc: "2.0", id: call?.id ?? null, error: { code, message } },
      status,
    );
  if (call?.jsonrpc !== "2.0" || typeof call.method !== "string") {
    return rpcError(-32600, "Invalid request", 400);
  }
  if (call.id === undefined) return new Response(null, { status: 202 }); // a notification
  const reply = (result: unknown) =>
    json({ jsonrpc: "2.0", id: call.id, result });

  switch (call.method) {
    case "initialize":
      return reply({
        protocolVersion: VERSIONS.includes(call.params?.protocolVersion)
          ? call.params.protocolVersion
          : VERSIONS[0],
        capabilities: { tools: {} },
        serverInfo: { name: "jarvis", title: "Jarvis", version: "1.0.0" },
        instructions: INSTRUCTIONS,
      });
    case "ping":
      return reply({});
    case "tools/list":
      return reply({ tools: TOOLS });
    case "tools/call": {
      const name = call.params?.name;
      if (!TOOLS.some((t) => t.name === name)) {
        return rpcError(-32602, "Unknown tool");
      }
      const args = readArgs(name, call.params.arguments ?? {});
      if (typeof args === "string") return reply(content(args, true));
      try {
        const result = await rpc(server, "app_tool", {
          p_user_id: userId,
          p_tool: name,
          p_args: args,
        }, fetcher) as { found?: boolean };
        return result.found === false
          ? reply(content("There is no such item. Call get_plan again.", true))
          : reply(content(JSON.stringify(result)));
      } catch (e) {
        console.error(`mcp: ${name} failed:`, (e as Error).message);
        return reply(
          content("Jarvis could not do this. Nothing was changed.", true),
        );
      }
    }
    default:
      return rpcError(-32601, "Method not found");
  }
}
