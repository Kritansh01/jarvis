-- Jarvis as a coach: it keeps separate named chats, remembers facts about the user,
-- and can suggest routines and goals, which the user saves with a tap.

create table public.chats (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(), -- time of the last question
  unique (id, user_id)
);
create index chats_user_idx on public.chats (user_id, updated_at desc);
alter table public.chats enable row level security;
revoke all on public.chats from anon, authenticated;
grant select, delete, update (title, pinned) on public.chats to authenticated;
grant select, insert, update on public.chats to service_role;
create policy "own rows" on public.chats for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create table public.chat_turns (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  chat_id uuid not null,
  question text not null check (char_length(question) <= 4000),
  answer text not null check (char_length(answer) <= 6000),
  suggestions jsonb not null default '[]', -- routines and goals, checked by the ask function
  suggestions_done boolean not null default false, -- the user saved or dismissed them
  created_at timestamptz not null default now(),
  foreign key (chat_id, user_id) references public.chats (id, user_id) on delete cascade
);
create index chat_turns_chat_idx on public.chat_turns (chat_id, id desc);
alter table public.chat_turns enable row level security;
revoke all on public.chat_turns from anon, authenticated;
grant select, update (suggestions_done) on public.chat_turns to authenticated;
grant select, insert, delete on public.chat_turns to service_role;
grant select, insert on public.jarvis_memory to service_role;
create policy "own rows" on public.chat_turns for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop function public.start_question(uuid, integer);
-- Counts one question and returns what the AI may know about this user.
-- status: 'ok', 'consent' (not agreed yet), 'no_chat' or 'limit'. No p_chat_id means a new chat. The caps keep the prompt small.
create function public.start_question(p_user_id uuid, p_daily integer, p_chat_id uuid default null) returns jsonb
language plpgsql set search_path = '' as $$
declare
  me public.profiles;
  chat_title text;
  local_now timestamp;
  today date;
begin
  select * into me from public.profiles where user_id = p_user_id;
  if not found or not (me.is_owner or me.ai_consent) then
    return jsonb_build_object('status', 'consent');
  end if;

  if p_chat_id is not null then
    select c.title into chat_title from public.chats c where c.id = p_chat_id and c.user_id = p_user_id;
    if not found then
      return jsonb_build_object('status', 'no_chat');
    end if;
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
    'history', (select coalesce(jsonb_agg(jsonb_build_object('question', h.question, 'answer', h.answer) order by h.id), '[]')
      from (select t.id, t.question, t.answer from public.chat_turns t
        where t.chat_id = p_chat_id and t.user_id = p_user_id order by t.id desc limit 12) h),
    'data', jsonb_build_object(
      'now', to_char(local_now, 'FMDay, DD FMMonth YYYY, HH24:MI'),
      'name', me.display_name,
      'chat_title', chat_title,
      -- The most important and newest facts first, up to about 24000 characters.
      'memories', (select coalesce(jsonb_agg(m.memory), '[]') from (
        select x.memory, sum(char_length(x.memory)) over (order by x.importance desc, x.created_at desc, x.id) as total
          from public.jarvis_memory x where x.user_id = p_user_id) m where m.total <= 24000),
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
revoke all on function public.start_question(uuid, integer, uuid) from public, anon, authenticated;
grant execute on function public.start_question(uuid, integer, uuid) to service_role;

-- Stores the answered question and any new facts, and returns the chat, which is created for
-- the first question. Keeps the newest 300 turns per chat and at most 500 facts (the user can
-- delete facts in the app). Facts are shared by all chats of the user.
create function public.save_turn(
  p_user_id uuid, p_chat_id uuid, p_title text, p_question text, p_answer text,
  p_suggestions jsonb, p_memories text[]
) returns uuid language plpgsql set search_path = '' as $$
declare
  chat uuid;
begin
  update public.chats c set updated_at = now()
    where c.id = p_chat_id and c.user_id = p_user_id returning c.id into chat;
  if chat is null then -- a new chat, or one that was deleted while the AI was answering
    insert into public.chats (user_id, title) values (p_user_id, p_title) returning id into chat;
  end if;
  insert into public.chat_turns (user_id, chat_id, question, answer, suggestions)
    values (p_user_id, chat, p_question, p_answer, p_suggestions);
  delete from public.chat_turns t where t.chat_id = chat and t.id <= (
    select o.id from public.chat_turns o where o.chat_id = chat order by o.id desc offset 300 limit 1);
  insert into public.jarvis_memory (user_id, category, memory)
    select p_user_id, 'chat', f.fact from unnest(p_memories) with ordinality f(fact, n)
      where not exists (select 1 from public.jarvis_memory x where x.user_id = p_user_id and x.memory = f.fact)
      order by f.n
      limit greatest(0, 500 - (select count(*) from public.jarvis_memory x where x.user_id = p_user_id));
  return chat;
end $$;
revoke all on function public.save_turn(uuid, uuid, text, text, text, jsonb, text[]) from public, anon, authenticated;
grant execute on function public.save_turn(uuid, uuid, text, text, text, jsonb, text[]) to service_role;
