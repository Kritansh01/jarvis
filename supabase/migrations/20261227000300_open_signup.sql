-- Makes it safe to let other people register.

-- 1. Voice costs the owner's ElevenLabs credits, so a new user cannot use it until approved.
--    Users can read this flag but not change it: they may update only the columns granted
--    in the previous migration. Everyone who already has an account stays approved.
alter table public.profiles add column voice_approved boolean not null default false;
update public.profiles set voice_approved = true;

drop function public.reserve_voice_chars(uuid, integer, integer, integer);
-- Returns 'ok', 'limit' or 'not_approved'. The daily limit is per user. The monthly limit
-- covers everyone, because all users share one ElevenLabs account.
create function public.reserve_voice_chars(p_user_id uuid, p_chars integer, p_daily integer, p_monthly integer)
returns text language plpgsql set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Kolkata')::date;
  day_used bigint;
  month_used bigint;
begin
  if not exists (select 1 from public.profiles where user_id = p_user_id and voice_approved) then
    return 'not_approved';
  end if;
  if p_chars is null or p_chars <= 0 or p_daily is null or p_monthly is null then
    return 'limit';
  end if;
  perform pg_advisory_xact_lock(hashtext('jarvis_voice_usage')); -- one reservation at a time
  select coalesce(sum(characters) filter (where usage_date = today and user_id = p_user_id), 0),
         coalesce(sum(characters), 0)
    into day_used, month_used
    from public.voice_usage where usage_date >= date_trunc('month', today)::date;
  if day_used + p_chars > p_daily or month_used + p_chars > p_monthly then
    return 'limit';
  end if;
  insert into public.voice_usage as u (usage_date, user_id, characters, requests)
    values (today, p_user_id, p_chars, 1)
    on conflict (usage_date, user_id) do update
      set characters = u.characters + excluded.characters, requests = u.requests + 1;
  return 'ok';
end $$;
revoke all on function public.reserve_voice_chars(uuid, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.reserve_voice_chars(uuid, integer, integer, integer) to service_role;
grant select on public.profiles to service_role;

-- 2. One user cannot fill the free database. The limits are far above normal use.
create function public.limit_rows() returns trigger
language plpgsql set search_path = '' as $$
declare
  used bigint;
begin
  execute format('select count(*) from public.%I where user_id = $1', tg_table_name)
    into used using new.user_id;
  if used >= tg_argv[0]::bigint then
    raise exception 'You have reached the limit of % entries here.', tg_argv[0];
  end if;
  return new;
end $$;
create trigger limit_rows before insert on public.goals
  for each row execute function public.limit_rows('200');
create trigger limit_rows before insert on public.routines
  for each row execute function public.limit_rows('200');
create trigger limit_rows before insert on public.jarvis_memory
  for each row execute function public.limit_rows('1000');
create trigger limit_rows before insert on public.daily_progress
  for each row execute function public.limit_rows('20000');
