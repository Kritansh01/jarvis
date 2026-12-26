-- Everyone hears the free voice of their own device by default. A user can switch on the
-- premium (ElevenLabs) voice, which counts as a request until the owner approves it in the app.

alter table public.profiles add column premium_voice boolean not null default false; -- the user's switch
alter table public.profiles add column is_owner boolean not null default false; -- only a migration can set this
-- When this runs on the live project, the owner is the only approved user.
update public.profiles set is_owner = true, premium_voice = true where voice_approved;
grant update (premium_voice) on public.profiles to authenticated;

-- Everyone who asked for the premium voice or already has it. Empty unless the owner asks.
-- Security definer: the owner may not read other profiles or auth.users directly.
create function public.voice_requests()
returns table (user_id uuid, email text, display_name text, approved boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles p where p.user_id = (select auth.uid()) and p.is_owner) then
    return;
  end if;
  return query
    select p.user_id, u.email::text, p.display_name, p.voice_approved
      from public.profiles p join auth.users u on u.id = p.user_id
      where (p.premium_voice or p.voice_approved) and not p.is_owner
      order by p.voice_approved, u.email;
end $$;
revoke all on function public.voice_requests() from public, anon, authenticated;
grant execute on function public.voice_requests() to authenticated;

-- Approves a request, or declines it / takes the voice back (this also turns the user's switch off).
create function public.set_voice_access(p_user_id uuid, p_approved boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles p where p.user_id = (select auth.uid()) and p.is_owner) then
    raise exception 'Only the owner can do this.' using errcode = '42501';
  end if;
  update public.profiles p
    set voice_approved = p_approved, premium_voice = p.premium_voice and p_approved
    where p.user_id = p_user_id and not p.is_owner;
end $$;
revoke all on function public.set_voice_access(uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_voice_access(uuid, boolean) to authenticated;
