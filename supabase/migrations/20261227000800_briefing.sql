-- The morning briefing for the iPhone Shortcut. Its key can fetch the briefing and nothing else.
alter table public.device_tokens add column scope text not null default 'all' check (scope in ('all', 'briefing'));
grant select (scope) on public.device_tokens to authenticated;

-- As before, but a briefing key does not count as a login for speak and ask.
create or replace function public.device_token_user(p_hash text) returns uuid
language sql set search_path = '' as $$
  update public.device_tokens set last_used_at = now()
    where token_hash = p_hash and revoked_at is null and scope = 'all' returning user_id;
$$;

-- The app makes the key on the user's device and sends only its hash. A new key replaces the
-- old one; without a hash the old one is only removed.
create function public.set_briefing_key(p_hash text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Log in first' using errcode = '42501';
  end if;
  update public.device_tokens set revoked_at = now()
    where user_id = auth.uid() and scope = 'briefing' and revoked_at is null;
  -- Old keys are of no use, and this keeps the table small.
  delete from public.device_tokens
    where user_id = auth.uid() and scope = 'briefing' and revoked_at < now() - interval '30 days';
  if p_hash is not null then
    insert into public.device_tokens (user_id, label, token_hash, scope)
      values (auth.uid(), 'iPhone briefing', p_hash, 'briefing');
  end if;
end $$;
revoke all on function public.set_briefing_key(text) from public, anon, authenticated;
grant execute on function public.set_briefing_key(text) to authenticated;

-- What the briefing needs, for the user of a live key, or null.
create function public.briefing_data(p_hash text) returns jsonb
language plpgsql set search_path = '' as $$
declare
  me public.profiles;
  today date;
begin
  update public.device_tokens set last_used_at = now()
    where token_hash = p_hash and revoked_at is null returning user_id into me.user_id;
  if me.user_id is null then
    return null;
  end if;
  select * into strict me from public.profiles where user_id = me.user_id;
  today := (now() at time zone me.timezone)::date;
  return jsonb_build_object(
    'user_id', me.user_id,
    'name', me.display_name,
    'language', me.briefing_language,
    'enabled', me.briefing_enabled,
    'date', today,
    'time', to_char(now() at time zone me.timezone, 'HH24:MI'),
    'routines', (select coalesce(jsonb_agg(r), '[]') from public.routines r where r.user_id = me.user_id),
    'goals', (select coalesce(jsonb_agg(g), '[]') from public.goals g where g.user_id = me.user_id),
    'done', (select coalesce(jsonb_agg(p.routine_id), '[]') from public.daily_progress p
      where p.user_id = me.user_id and p.progress_date = today and p.completed and p.routine_id is not null)
  );
end $$;
revoke all on function public.briefing_data(text) from public, anon, authenticated;
grant execute on function public.briefing_data(text) to service_role;
