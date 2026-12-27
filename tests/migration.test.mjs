// Runs the real migration in PGlite (PostgreSQL in Node), so Docker is not needed.
// The auth schema and roles below are small stand-ins for the ones Supabase provides.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";
const dir = new URL("../supabase/migrations/", import.meta.url);

const db = new PGlite();
await db.exec(`
  create role authenticator; create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
  insert into auth.users values ('${A}'), ('${B}');
`);
for (const f of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
  // Data that already exists when the second migration runs, as on the live project.
  if (f.startsWith("20261227000200")) {
    await db.exec("insert into voice_usage values ((now() at time zone 'Asia/Kolkata')::date, 186, 3)");
  }
  await db.exec(await readFile(new URL(f, dir), "utf8"));
}

async function as(role, uid, sql) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false); set role ${role};`);
  try {
    return (await db.query(sql)).rows;
  } finally {
    await db.exec("reset role");
  }
}

test("every public table has RLS", async () => {
  const { rows } = await db.query(
    "select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity",
  );
  assert.deepEqual(rows, []);
});

test("a user sees and changes only their own rows", async () => {
  const [goal] = await as("authenticated", A, "insert into goals (title) values ('Sample goal') returning id, user_id");
  assert.equal(goal.user_id, A);
  assert.equal((await as("authenticated", A, "select * from goals")).length, 1);
  assert.equal((await as("authenticated", B, "select * from goals")).length, 0);
  assert.equal((await as("authenticated", B, "update goals set title = 'x' returning id")).length, 0);
  assert.equal((await as("authenticated", B, "delete from goals returning id")).length, 0);
  await assert.rejects(as("authenticated", B, `insert into goals (title, user_id) values ('x', '${A}')`), /row-level security/);
  await assert.rejects(as("authenticated", B, `insert into daily_progress (goal_id) values ('${goal.id}')`), /foreign key/);
  await as("authenticated", A, `insert into daily_progress (goal_id, completed) values ('${goal.id}', true)`);
  await assert.rejects(as("anon", null, "select * from goals"), /permission denied/);
});

test("invalid values are rejected", async () => {
  await assert.rejects(as("authenticated", A, "insert into routines (title, local_time, repeat_days) values ('x', '07:00', '{8}')"), /check constraint/);
  await assert.rejects(as("authenticated", A, "insert into daily_progress (completed) values (true)"), /check constraint/);
});

test("every user has a profile and can change only their own", async () => {
  await db.exec("insert into auth.users values ('00000000-0000-0000-0000-00000000000c')");
  assert.equal((await db.query("select * from profiles")).rows.length, 3); // two backfilled, one from the trigger
  const [mine] = await as("authenticated", A, "select * from profiles");
  assert.equal(mine.user_id, A);
  assert.equal(mine.timezone, "Asia/Kolkata");
  assert.equal((await as("authenticated", A, "update profiles set display_name = 'Sample' returning user_id")).length, 1);
  assert.equal((await as("authenticated", B, "select display_name from profiles"))[0].display_name, null);
  await assert.rejects(as("authenticated", A, "update profiles set timezone = 'Mars/Base'"), /time zone/);
  await assert.rejects(as("authenticated", A, `update profiles set user_id = '${B}'`), /permission denied/);
  await assert.rejects(as("anon", null, "select * from profiles"), /permission denied/);
});

test("device tokens belong to one user, can be revoked and hide their hash", async () => {
  const hash = "a".repeat(64);
  const owner = async () => (await as("service_role", null, `select device_token_user('${hash}') as id`))[0].id;
  assert.equal(await owner(), null);
  await as("service_role", null, `insert into device_tokens (user_id, label, token_hash) values ('${A}', 'pc', '${hash}')`);
  assert.equal(await owner(), A);
  assert.equal((await as("authenticated", A, "select id, label, last_used_at from device_tokens")).length, 1);
  assert.equal((await as("authenticated", B, "select id from device_tokens")).length, 0);
  await assert.rejects(as("authenticated", A, "select token_hash from device_tokens"), /permission denied/);
  await assert.rejects(as("authenticated", A, `select device_token_user('${hash}')`), /permission denied/);
  await as("service_role", null, "update device_tokens set revoked_at = now()");
  assert.equal(await owner(), null);
});

test("voice: approval first, daily limit per user, monthly shared, server only", async () => {
  const C = "00000000-0000-0000-0000-00000000000c"; // registered after the last migration
  const reserve = async (user, n, day, month) =>
    (await as("service_role", null, `select reserve_voice_chars('${user}', ${n}, ${day}, ${month}) as r`))[0].r;
  assert.equal(await reserve(C, 1, 100, 1000), "not_approved");
  await assert.rejects(as("authenticated", C, "update profiles set voice_approved = true"), /permission denied/);
  assert.equal(await reserve(A, 60, 100, 1000), "ok"); // month: 186 kept from before + 60
  assert.equal(await reserve(A, 41, 100, 1000), "limit");
  assert.equal(await reserve(B, 41, 100, 1000), "ok"); // B has a separate daily limit
  assert.equal(await reserve(A, 40, 100, 1000), "ok"); // month: 327
  assert.equal(await reserve(B, 1, 1000, 327), "limit");
  assert.equal(await reserve(B, 1, 1000, 328), "ok");
  assert.equal(await reserve(A, -5, 100, 1000), "limit");
  await assert.rejects(as("authenticated", A, `select reserve_voice_chars('${A}', 1, 100, 100)`), /permission denied/);
  await assert.rejects(as("authenticated", A, "select * from voice_usage"), /permission denied/);
});

test("one user cannot fill the database", async () => {
  const add = (n) => as("authenticated", B, `insert into goals (title) select 'Sample ' || i from generate_series(1, ${n}) i`);
  await add(200);
  await assert.rejects(add(1), /limit of 200/);
  await as("authenticated", A, "insert into goals (title) values ('Sample')"); // others are not affected
});

test("premium voice: users ask, only the owner sees requests and approves", async () => {
  const C = "00000000-0000-0000-0000-00000000000c";
  // Both early users became owners in the migration; the live project had only one. Keep A.
  await db.exec(`update profiles set is_owner = false, voice_approved = false, premium_voice = false where user_id = '${B}';
    update auth.users set email = 'sample@example.com' where id = '${C}'`);
  const profile = async (user) => (await as("authenticated", user, "select premium_voice, voice_approved, is_owner from profiles"))[0];
  const requests = (user) => as("authenticated", user, "select * from voice_requests()");
  const decide = (user, target, yes) => as("authenticated", user, `select set_voice_access('${target}', ${yes})`);

  assert.deepEqual(await profile(C), { premium_voice: false, voice_approved: false, is_owner: false });
  assert.deepEqual(await requests(A), []);
  await as("authenticated", C, "update profiles set premium_voice = true");
  assert.deepEqual(await requests(A), [{ user_id: C, email: "sample@example.com", display_name: null, approved: false }]);

  assert.deepEqual(await requests(B), []);
  assert.deepEqual(await requests(C), []);
  await assert.rejects(decide(C, C, true), /Only the owner/);
  await assert.rejects(as("authenticated", C, "update profiles set is_owner = true"), /permission denied/);
  await assert.rejects(as("anon", null, "select * from voice_requests()"), /permission denied/);
  await assert.rejects(as("anon", null, `select set_voice_access('${C}', true)`), /permission denied/);
  assert.equal((await profile(C)).voice_approved, false);

  await decide(A, C, true);
  assert.deepEqual(await profile(C), { premium_voice: true, voice_approved: true, is_owner: false });
  await decide(A, C, false);
  assert.deepEqual(await profile(C), { premium_voice: false, voice_approved: false, is_owner: false });
  await decide(A, A, false); // the owner cannot lose access by accident
  assert.equal((await profile(A)).voice_approved, true);
});

test("ask: consent, daily limit, only the user's own data, server only", async () => {
  const C = "00000000-0000-0000-0000-00000000000c";
  const start = async (user, daily = 2) =>
    (await as("service_role", null, `select start_question('${user}', ${daily}) as r`))[0].r;
  await as("authenticated", C, "insert into routines (title, local_time) values ('Sample walk', '06:00')");
  assert.deepEqual(await start(C), { status: "consent" });
  await as("authenticated", C, "update profiles set ai_consent = true");

  const first = await start(C);
  assert.equal(first.status, "ok");
  assert.equal(first.is_owner, false);
  assert.deepEqual(first.data.routines.map((r) => [r.title, r.time, r.done_today]), [["Sample walk", "06:00", false]]);
  assert.deepEqual(first.data.goals, []); // A and B have goals
  assert.doesNotMatch(JSON.stringify(first), /example.com/);
  assert.equal((await start(C)).status, "ok");
  assert.deepEqual(await start(C), { status: "limit" });

  const owner = await start(A); // no consent needed: the owner uses OpenAI
  assert.equal(owner.is_owner, true);
  assert.equal(owner.data.done_last_7_days[0].title, "Sample goal");
  assert.equal((await start(A, 0)).status, "limit");
  await assert.rejects(as("authenticated", C, `select start_question('${A}', 9)`), /permission denied/);
  await assert.rejects(as("authenticated", C, "select * from ai_usage"), /permission denied/);
});

test("coach: named chats and shared facts are saved per user, trimmed, and private", async () => {
  const C = "00000000-0000-0000-0000-00000000000c";
  const turn = async (chat, text, facts = "{}", user = C) =>
    (await as("service_role", null, `select save_turn('${user}', ${chat ? `'${chat}'` : "null"}, 'Job hunt', '${text}', 'Answer', '[]', '${facts}') as id`))[0].id;
  const start = async (chat, user = C) =>
    (await as("service_role", null, `select start_question('${user}', 9, '${chat}') as r`))[0].r;
  const mine = (sql) => as("authenticated", C, sql);

  const job = await turn(null, "First", '{"Sample fact","Sample fact 2"}');
  assert.equal(await turn(job, "Second", '{"Sample fact"}'), job);
  const gym = await turn(null, "Other chat");
  assert.notEqual(gym, job);
  assert.equal((await mine("select * from chats")).length, 2);
  assert.equal((await mine("select * from jarvis_memory")).length, 2); // no duplicate
  assert.equal((await as("authenticated", B, "select * from chats")).length, 0);
  assert.equal((await as("authenticated", B, "select * from chat_turns")).length, 0);

  await db.exec(`delete from ai_usage where user_id = '${C}'`);
  const r = await start(job);
  assert.equal(r.data.chat_title, "Job hunt");
  assert.deepEqual(r.history.map((h) => h.question), ["First", "Second"]);
  assert.deepEqual([...(await start(gym)).data.memories].sort(), ["Sample fact", "Sample fact 2"]);
  assert.equal((await start(job, A)).status, "no_chat"); // the owner cannot open it either
  assert.notEqual(await turn(job, "Not mine", "{}", A), job);

  await mine(`update chats set title = 'Daily Job Hunt', pinned = true where id = '${job}'`);
  await mine("update chat_turns set suggestions_done = true");
  for (const sql of [
    `update chats set user_id = '${A}'`,
    "update chat_turns set answer = 'x'",
    `insert into chats (user_id, title) values ('${C}', 'x')`,
    `insert into chat_turns (user_id, chat_id, question, answer) values ('${C}', '${gym}', 'x', 'x')`,
    `select save_turn('${C}', null, 'x', 'x', 'x', '[]', '{}')`,
  ]) await assert.rejects(mine(sql), /permission denied/);
  await assert.rejects(as("anon", null, "select * from chats"), /permission denied/);

  await db.exec(`insert into chat_turns (user_id, chat_id, question, answer) select '${C}', '${gym}', 'q' || i, 'a' from generate_series(1, 305) i`);
  await turn(gym, "Newest");
  assert.equal((await mine(`select * from chat_turns where chat_id = '${gym}'`)).length, 300);
  assert.equal((await mine("select * from chat_turns where question = 'Newest'")).length, 1);

  await mine(`delete from chats where id = '${job}'`);
  assert.equal((await mine(`select * from chat_turns where chat_id = '${job}'`)).length, 0);
  assert.equal((await mine("select * from jarvis_memory")).length, 2); // facts stay
});

test("chatgpt: the tools work on the user's own data only", async () => {
  const D = "00000000-0000-0000-0000-00000000000d";
  await db.exec(`insert into auth.users values ('${D}')`);
  const tool = async (name, args, user = D) =>
    (await as("service_role", null, `select app_tool('${user}', '${name}', '${JSON.stringify(args)}') as r`))[0].r;
  const items = [
    { type: "goal", title: "Sample job", description: null, target_date: null, priority: 2 },
    { type: "routine", title: "Sample Java", time: "20:00", days: [1, 5] },
  ];
  assert.deepEqual(await tool("save_plan", { items }), { added: 2, already_there: 0 });
  assert.deepEqual(await tool("save_plan", { items }), { added: 0, already_there: 2 });

  let plan = await tool("get_plan", {});
  assert.equal(plan.goals[0].title, "Sample job");
  const [r] = plan.routines;
  assert.deepEqual([r.title, r.time, r.days, r.on, r.done_today], ["Sample Java", "20:00", [1, 5], true, false]);

  assert.deepEqual(await tool("change_routine", { id: r.id, time: "19:30", on: false }), { found: true });
  assert.deepEqual(await tool("mark_done", { id: r.id, done: true }), { found: true });
  assert.deepEqual(await tool("mark_done", { id: plan.goals[0].id, done: true }), { found: true });
  plan = await tool("get_plan", {});
  assert.deepEqual([plan.routines[0].title, plan.routines[0].time, plan.routines[0].on, plan.routines[0].done_today], ["Sample Java", "19:30", false, true]);
  assert.deepEqual(plan.routines[0].days, [1, 5]);
  assert.equal(plan.goals[0].done_today, true);
  assert.deepEqual(await tool("mark_done", { id: r.id, done: false }), { found: true });
  assert.equal((await tool("get_plan", {})).routines[0].done_today, false);

  // Another user's id finds nothing.
  assert.deepEqual(await tool("change_routine", { id: r.id, title: "x" }, B), { found: false });
  assert.deepEqual(await tool("mark_done", { id: r.id, done: true }, B), { found: false });

  assert.deepEqual(await tool("remember", { facts: ["Likes tea", "Runs"] }), { added: 2 });
  assert.deepEqual(await tool("remember", { facts: ["Runs"] }), { added: 0 });
  await assert.rejects(tool("drop", {}), /Unknown tool/);
  await assert.rejects(as("authenticated", D, `select app_tool('${D}', 'get_plan', '{}')`), /permission denied/);
});

test("chatgpt: a connected app's token is refused by the REST API", async () => {
  const check = (claims) => db.query("select set_config('request.jwt.claims', $1, false)", [claims])
    .then(() => as("authenticated", A, "select refuse_connected_apps()"));
  await check("");
  await check('{"sub":"a","role":"authenticated"}');
  await assert.rejects(check('{"sub":"a","client_id":"x"}'), /Connected apps/);
  await check("");
});

test("briefing: the iPhone key reaches the briefing and nothing else", async () => {
  const E = "00000000-0000-0000-0000-00000000000e";
  await db.exec(`insert into auth.users values ('${E}')`);
  const [one, two] = ["1".repeat(64), "2".repeat(64)];
  const set = (hash) => as("authenticated", E, `select set_briefing_key(${hash ? `'${hash}'` : ""})`);
  const data = async (hash) => (await as("service_role", null, `select briefing_data('${hash}') as d`))[0].d;
  await as("authenticated", E, "insert into routines (title, local_time) values ('Sample walk', '06:30')");

  await set(one);
  const d = await data(one);
  assert.equal(d.user_id, E);
  assert.equal(d.enabled, true);
  assert.deepEqual(d.routines.map((r) => [r.title, r.local_time, r.repeat_days.length]), [["Sample walk", "06:30:00", 7]]);
  assert.deepEqual([d.goals, d.done], [[], []]);
  assert.match(d.date, /^\d{4}-\d\d-\d\d$/);
  assert.equal((await as("service_role", null, `select device_token_user('${one}') as id`))[0].id, null); // not speak or ask

  await set(two); // replaces the first key
  assert.equal(await data(one), null);
  assert.equal((await data(two)).user_id, E);
  await set();
  assert.equal(await data(two), null);

  await assert.rejects(as("anon", null, `select set_briefing_key('${one}')`), /permission denied/);
  await assert.rejects(as("authenticated", null, `select set_briefing_key('${"3".repeat(64)}')`), /Log in first/);
  await assert.rejects(as("authenticated", E, `select briefing_data('${two}')`), /permission denied/);
});
