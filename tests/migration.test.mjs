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
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
  insert into auth.users values ('${A}'), ('${B}');
`);
for (const f of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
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

test("voice limits hold and only the server can use them", async () => {
  const reserve = async (n, day, month) =>
    (await as("service_role", null, `select reserve_voice_chars(${n}, ${day}, ${month}) as ok`))[0].ok;
  assert.equal(await reserve(60, 100, 1000), true);
  assert.equal(await reserve(41, 100, 1000), false);
  assert.equal(await reserve(40, 100, 1000), true);
  assert.equal(await reserve(1, 1000, 100), false);
  assert.equal(await reserve(-5, 100, 1000), false);
  await assert.rejects(as("authenticated", A, "select reserve_voice_chars(1, 100, 100)"), /permission denied/);
  await assert.rejects(as("authenticated", A, "select * from voice_usage"), /permission denied/);
});
