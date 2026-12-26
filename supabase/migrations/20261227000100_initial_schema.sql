-- Jarvis initial schema. Every user-owned table has user_id plus Row Level Security.

create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  description text check (char_length(description) <= 2000),
  target_date date,
  priority smallint not null default 3 check (priority between 1 and 5), -- 1 = highest
  status text not null default 'active' check (status in ('active', 'paused', 'completed', 'dropped')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create index goals_user_idx on public.goals (user_id, status);

create table public.routines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  local_time time not null,
  timezone text not null default 'Asia/Kolkata',
  repeat_days smallint[] not null default '{1,2,3,4,5,6,7}' -- ISO days: 1 = Monday
    check (cardinality(repeat_days) > 0 and repeat_days <@ '{1,2,3,4,5,6,7}'::smallint[]),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create index routines_user_idx on public.routines (user_id, is_active);

-- One row per day for one goal or one routine. The composite foreign keys stop a row
-- from pointing at another user's goal or routine.
create table public.daily_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  progress_date date not null default ((now() at time zone 'Asia/Kolkata')::date),
  goal_id uuid,
  routine_id uuid,
  completed boolean not null default false,
  notes text check (char_length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(goal_id, routine_id) = 1),
  foreign key (goal_id, user_id) references public.goals (id, user_id) on delete cascade,
  foreign key (routine_id, user_id) references public.routines (id, user_id) on delete cascade,
  unique (user_id, progress_date, goal_id),
  unique (user_id, progress_date, routine_id)
);

create table public.jarvis_memory (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  category text not null default 'general' check (char_length(category) between 1 and 50),
  memory text not null check (char_length(memory) between 1 and 4000),
  importance smallint not null default 3 check (importance between 1 and 5), -- 5 = most important
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index jarvis_memory_user_idx on public.jarvis_memory (user_id, importance desc);

do $$
declare t text;
begin
  foreach t in array array['goals', 'routines', 'daily_progress', 'jarvis_memory'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format(
      'create policy "own rows" on public.%I for all to authenticated
         using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
    execute format(
      'create trigger set_updated_at before update on public.%I
         for each row execute function public.set_updated_at()', t);
  end loop;
end $$;

-- ElevenLabs usage counter. Holds counts only, never the spoken text. No policies on
-- purpose: only the server (service role) may touch it.
create table public.voice_usage (
  usage_date date primary key,
  characters integer not null default 0 check (characters >= 0),
  requests integer not null default 0 check (requests >= 0)
);
alter table public.voice_usage enable row level security;
revoke all on public.voice_usage from anon, authenticated;
grant select, insert, update on public.voice_usage to service_role;

-- Reserves characters before calling ElevenLabs. Returns false when a limit would be passed.
create function public.reserve_voice_chars(p_chars integer, p_daily integer, p_monthly integer)
returns boolean language plpgsql set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Kolkata')::date;
  day_used bigint;
  month_used bigint;
begin
  if p_chars is null or p_chars <= 0 or p_daily is null or p_monthly is null then
    return false;
  end if;
  perform pg_advisory_xact_lock(hashtext('jarvis_voice_usage')); -- one reservation at a time
  select coalesce(sum(characters) filter (where usage_date = today), 0), coalesce(sum(characters), 0)
    into day_used, month_used
    from public.voice_usage where usage_date >= date_trunc('month', today)::date;
  if day_used + p_chars > p_daily or month_used + p_chars > p_monthly then
    return false;
  end if;
  insert into public.voice_usage as u (usage_date, characters, requests) values (today, p_chars, 1)
    on conflict (usage_date) do update
      set characters = u.characters + excluded.characters, requests = u.requests + 1;
  return true;
end $$;
revoke all on function public.reserve_voice_chars(integer, integer, integer) from public, anon, authenticated;
grant execute on function public.reserve_voice_chars(integer, integer, integer) to service_role;
