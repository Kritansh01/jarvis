-- Milestone 1: a profile per user, revocable device tokens and per-user voice limits.

create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (char_length(display_name) between 1 and 80),
  timezone text not null default 'Asia/Kolkata',
  briefing_enabled boolean not null default true,
  briefing_time time not null default '07:00',
  briefing_language text not null default 'hinglish' check (briefing_language in ('hinglish', 'hindi', 'english')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Also refuses an unknown timezone: the conversion below raises an error for one.
create function public.check_profile() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform now() at time zone new.timezone;
  new.updated_at = now();
  return new;
end $$;
create trigger check_profile before insert or update on public.profiles
  for each row execute function public.check_profile();

-- Every new user gets a profile. Security definer: the auth service may not write to public tables.
create function public.create_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;
revoke all on function public.create_profile() from public, anon, authenticated;
create trigger create_profile after insert on auth.users
  for each row execute function public.create_profile();
insert into public.profiles (user_id) select id from auth.users on conflict do nothing;

alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, timezone, briefing_enabled, briefing_time, briefing_language)
  on public.profiles to authenticated;
create policy "read own" on public.profiles for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "update own" on public.profiles for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Tokens for devices that cannot log in, such as an iPhone Shortcut. Only the SHA-256 hash
-- is stored. A token reaches only the functions that accept it, never the tables.
create table public.device_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null check (char_length(label) between 1 and 50),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
create index device_tokens_user_idx on public.device_tokens (user_id);
alter table public.device_tokens enable row level security;
revoke all on public.device_tokens from anon, authenticated;
grant select (id, user_id, label, created_at, last_used_at, revoked_at) on public.device_tokens to authenticated;
grant select, insert, update on public.device_tokens to service_role;
create policy "read own" on public.device_tokens for select to authenticated
  using ((select auth.uid()) = user_id);

-- The user a live token belongs to, or null.
create function public.device_token_user(p_hash text) returns uuid
language sql set search_path = '' as $$
  update public.device_tokens set last_used_at = now()
    where token_hash = p_hash and revoked_at is null returning user_id;
$$;
revoke all on function public.device_token_user(text) from public, anon, authenticated;
grant execute on function public.device_token_user(text) to service_role;

-- Count voice use per user. Rows from before this migration keep a null user.
alter table public.voice_usage add column user_id uuid references auth.users(id) on delete set null;
alter table public.voice_usage drop constraint voice_usage_pkey;
create unique index voice_usage_day_user on public.voice_usage (usage_date, user_id);

drop function public.reserve_voice_chars(integer, integer, integer);
-- The daily limit is per user. The monthly limit covers everyone, because all users
-- share one ElevenLabs account.
create function public.reserve_voice_chars(p_user_id uuid, p_chars integer, p_daily integer, p_monthly integer)
returns boolean language plpgsql set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Kolkata')::date;
  day_used bigint;
  month_used bigint;
begin
  if p_user_id is null or p_chars is null or p_chars <= 0 or p_daily is null or p_monthly is null then
    return false;
  end if;
  perform pg_advisory_xact_lock(hashtext('jarvis_voice_usage')); -- one reservation at a time
  select coalesce(sum(characters) filter (where usage_date = today and user_id = p_user_id), 0),
         coalesce(sum(characters), 0)
    into day_used, month_used
    from public.voice_usage where usage_date >= date_trunc('month', today)::date;
  if day_used + p_chars > p_daily or month_used + p_chars > p_monthly then
    return false;
  end if;
  insert into public.voice_usage as u (usage_date, user_id, characters, requests)
    values (today, p_user_id, p_chars, 1)
    on conflict (usage_date, user_id) do update
      set characters = u.characters + excluded.characters, requests = u.requests + 1;
  return true;
end $$;
revoke all on function public.reserve_voice_chars(uuid, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.reserve_voice_chars(uuid, integer, integer, integer) to service_role;
