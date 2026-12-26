-- "Ask Jarvis": questions answered by an AI provider.

-- The free Gemini tier lets Google use and review what is sent, so users must agree first.
alter table public.profiles add column ai_consent boolean not null default false;
grant update (ai_consent) on public.profiles to authenticated;

-- Counts questions only. The questions and answers are never stored.
create table public.ai_usage (
  usage_date date not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  requests integer not null check (requests > 0),
  primary key (usage_date, user_id)
);
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;
grant select, insert, update on public.ai_usage to service_role;

-- Counts one question and returns what the AI may know about this user.
-- status: 'ok', 'consent' (not agreed yet) or 'limit'. The caps keep the prompt small.
create function public.start_question(p_user_id uuid, p_daily integer) returns jsonb
language plpgsql set search_path = '' as $$
declare
  me public.profiles;
  local_now timestamp;
  today date;
begin
  select * into me from public.profiles where user_id = p_user_id;
  if not found or not (me.is_owner or me.ai_consent) then
    return jsonb_build_object('status', 'consent');
  end if;

  insert into public.ai_usage as u (usage_date, user_id, requests)
    select (now() at time zone 'Asia/Kolkata')::date, p_user_id, 1 where p_daily > 0
    on conflict (usage_date, user_id) do update set requests = u.requests + 1 where u.requests < p_daily;
  if not found then
    return jsonb_build_object('status', 'limit');
  end if;

  local_now := now() at time zone me.timezone;
  today := local_now::date;
  return jsonb_build_object(
    'status', 'ok',
    'is_owner', me.is_owner,
    'language', me.briefing_language,
    'data', jsonb_build_object(
      'now', to_char(local_now, 'FMDay, DD FMMonth YYYY, HH24:MI'),
      'routines', (select coalesce(jsonb_agg(r), '[]') from (
        select r.title, to_char(r.local_time, 'HH24:MI') as time, r.repeat_days as days, r.is_active as "on",
               exists (select 1 from public.daily_progress p
                 where p.routine_id = r.id and p.progress_date = today and p.completed) as done_today
          from public.routines r where r.user_id = p_user_id
          order by r.is_active desc, r.local_time limit 50) r),
      'goals', (select coalesce(jsonb_agg(g), '[]') from (
        select g.title, left(g.description, 300) as details, g.target_date, g.priority, g.status
          from public.goals g where g.user_id = p_user_id
          order by (g.status = 'active') desc, g.priority limit 30) g),
      'done_last_7_days', (select coalesce(jsonb_agg(d), '[]') from (
        select p.progress_date as date, coalesce(r.title, g.title) as title
          from public.daily_progress p
          left join public.routines r on r.id = p.routine_id
          left join public.goals g on g.id = p.goal_id
          where p.user_id = p_user_id and p.completed and p.progress_date between today - 6 and today
          order by p.progress_date desc limit 100) d)
    )
  );
end $$;
revoke all on function public.start_question(uuid, integer) from public, anon, authenticated;
grant execute on function public.start_question(uuid, integer) to service_role;
grant select on public.goals, public.routines, public.daily_progress to service_role;
