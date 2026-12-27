-- Lets a user connect their own ChatGPT to Jarvis (the mcp function, OAuth login).

-- 1. An OAuth token would otherwise have the user's full access to the REST API. A connected
--    app may use only the mcp function, so PostgREST refuses its tokens before every request.
create function public.refuse_connected_apps() returns void
language plpgsql stable set search_path = '' as $$
begin
  if nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'client_id' is not null then
    raise exception 'Connected apps cannot use this API' using errcode = '42501';
  end if;
end $$;
grant execute on function public.refuse_connected_apps() to anon, authenticated, service_role;
alter role authenticator set pgrst.db_pre_request = 'public.refuse_connected_apps';
notify pgrst, 'reload config';

-- 2. What a connected app can do. There is no delete on purpose. The mcp function has checked
--    the user and the arguments; every statement here is limited to p_user_id.
create function public.app_tool(p_user_id uuid, p_tool text, p_args jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  tz text;
  local_now timestamp;
  today date;
  item jsonb;
  added integer := 0;
  n integer;
begin
  select timezone into strict tz from public.profiles where user_id = p_user_id;
  local_now := now() at time zone tz;
  today := local_now::date;

  if p_tool = 'get_plan' then
    return jsonb_build_object(
      'now', to_char(local_now, 'FMDay, DD FMMonth YYYY, HH24:MI'),
      'routines', (select coalesce(jsonb_agg(jsonb_build_object(
          'id', r.id, 'title', r.title, 'time', to_char(r.local_time, 'HH24:MI'), 'days', r.repeat_days,
          'on', r.is_active, 'done_today', exists (select 1 from public.daily_progress p
            where p.routine_id = r.id and p.progress_date = today and p.completed)) order by r.local_time), '[]')
        from public.routines r where r.user_id = p_user_id),
      'goals', (select coalesce(jsonb_agg(jsonb_build_object(
          'id', g.id, 'title', g.title, 'description', g.description, 'target_date', g.target_date,
          'priority', g.priority, 'status', g.status, 'done_today', exists (select 1 from public.daily_progress p
            where p.goal_id = g.id and p.progress_date = today and p.completed)) order by g.priority), '[]')
        from public.goals g where g.user_id = p_user_id));

  elsif p_tool = 'save_plan' then
    for item in select * from jsonb_array_elements(p_args -> 'items') loop
      if item ->> 'type' = 'routine' then
        insert into public.routines (user_id, title, local_time, timezone, repeat_days)
          select p_user_id, item ->> 'title', (item ->> 'time')::time, tz, d.days
          from (select array_agg(v::smallint) as days from jsonb_array_elements_text(item -> 'days') v) d
          -- A repeated call must not add the same routine twice.
          where not exists (select 1 from public.routines r where r.user_id = p_user_id and r.is_active
            and r.title = item ->> 'title' and r.local_time = (item ->> 'time')::time and r.repeat_days = d.days);
      else
        insert into public.goals (user_id, title, description, target_date, priority)
          select p_user_id, item ->> 'title', item ->> 'description', (item ->> 'target_date')::date,
                 (item ->> 'priority')::smallint
          where not exists (select 1 from public.goals g where g.user_id = p_user_id and g.status = 'active'
            and g.title = item ->> 'title');
      end if;
      get diagnostics n = row_count;
      added := added + n;
    end loop;
    return jsonb_build_object('added', added, 'already_there', jsonb_array_length(p_args -> 'items') - added);

  elsif p_tool = 'change_routine' then
    update public.routines r set
        title = coalesce(p_args ->> 'title', r.title),
        local_time = coalesce((p_args ->> 'time')::time, r.local_time),
        repeat_days = coalesce((select array_agg(v::smallint) from jsonb_array_elements_text(p_args -> 'days') v), r.repeat_days),
        is_active = coalesce((p_args ->> 'on')::boolean, r.is_active)
      where r.id = (p_args ->> 'id')::uuid and r.user_id = p_user_id;
    return jsonb_build_object('found', found);

  elsif p_tool = 'mark_done' then
    insert into public.daily_progress (user_id, progress_date, routine_id, completed)
      select p_user_id, today, r.id, (p_args ->> 'done')::boolean from public.routines r
        where r.id = (p_args ->> 'id')::uuid and r.user_id = p_user_id
      on conflict (user_id, progress_date, routine_id) do update set completed = excluded.completed;
    if not found then
      insert into public.daily_progress (user_id, progress_date, goal_id, completed)
        select p_user_id, today, g.id, (p_args ->> 'done')::boolean from public.goals g
          where g.id = (p_args ->> 'id')::uuid and g.user_id = p_user_id
        on conflict (user_id, progress_date, goal_id) do update set completed = excluded.completed;
    end if;
    return jsonb_build_object('found', found);

  elsif p_tool = 'remember' then
    insert into public.jarvis_memory (user_id, category, memory)
      select p_user_id, 'chatgpt', f.fact from jsonb_array_elements_text(p_args -> 'facts') f(fact)
        where not exists (select 1 from public.jarvis_memory x where x.user_id = p_user_id and x.memory = f.fact);
    get diagnostics n = row_count;
    return jsonb_build_object('added', n);
  end if;
  raise exception 'Unknown tool';
end $$;
revoke all on function public.app_tool(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.app_tool(uuid, text, jsonb) to service_role;
grant insert, update on public.routines, public.daily_progress to service_role;
grant insert on public.goals to service_role;
