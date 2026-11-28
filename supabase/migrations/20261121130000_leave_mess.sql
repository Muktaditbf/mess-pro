-- A member leaves by themselves once settled. The server checks the balance with the
-- ledger first, then calls this with the service role. The last-manager rule still applies.

create or replace function private.guard_member_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.mess_id, new.user_id) is distinct from (old.mess_id, old.user_id) then
    raise exception 'member_immutable';
  end if;
  if not (private.is_system() or private.is_mess_manager(old.mess_id) or (select auth.role()) = 'service_role')
     and (new.role, new.left_on, new.joined_on) is distinct from (old.role, old.left_on, old.joined_on) then
    raise exception 'not_manager';
  end if;
  if old.role = 'manager' and old.left_on is null
     and (new.role <> 'manager' or new.left_on is not null)
     and not exists (
       select 1 from public.mess_members
       where mess_id = old.mess_id and id <> old.id and role = 'manager' and left_on is null
     ) then
    raise exception 'last_manager';
  end if;
  return new;
end
$$;

create function public.leave_mess(p_member_id uuid, p_actor uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.mess_members where id = p_member_id and user_id = p_actor and left_on is null
  ) then
    raise exception 'not_member';
  end if;
  perform set_config('mess.actor', p_actor::text, true);
  update public.mess_members set left_on = public.dhaka_today() where id = p_member_id;
end
$$;

revoke all on function public.leave_mess(uuid, uuid) from anon, authenticated, public;
grant execute on function public.leave_mess(uuid, uuid) to service_role;
