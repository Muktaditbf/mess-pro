-- Account deletion. Before the login is removed, every reference to it is cleared in
-- system mode, so the profile can be deleted without tripping the guards. Past meals and payments stay
-- under the member's display name, so the mess's numbers don't change.

create or replace function private.entry_status() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_manager boolean := private.is_system() or private.is_mess_manager(new.mess_id);
begin
  if tg_op = 'INSERT' then
    new.created_by := private.current_actor();
    if v_manager then
      new.status := 'approved';
      new.approved_by := new.created_by;
    else
      new.status := 'pending';
      new.approved_by := null;
    end if;
  else
    if private.is_system() then
      return new; -- trusted internal update (e.g. removing a deleted account's name)
    end if;
    if new.mess_id <> old.mess_id then
      raise exception 'mess_immutable';
    end if;
    new.created_by := old.created_by;
    if new.status is distinct from old.status then
      if not v_manager then
        raise exception 'not_manager';
      end if;
      new.approved_by := case when new.status = 'approved' then private.current_actor() end;
    elsif not v_manager then
      new.approved_by := old.approved_by;
    end if;
    new.updated_at := now();
  end if;
  return new;
end
$$;

create or replace function private.bill_defaults() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    -- Recurring copies (system mode) keep the original creator; everyone else is recorded as themselves.
    if not private.is_system() then
      new.created_by := private.current_actor();
    end if;
  else
    if private.is_system() then
      return new;
    end if;
    if new.mess_id <> old.mess_id then
      raise exception 'mess_immutable';
    end if;
    new.created_by := old.created_by;
    new.updated_at := now();
  end if;
  return new;
end
$$;

create or replace function private.guard_member_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.is_system() then
    return new;
  end if;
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

create function public.anonymize_user(p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('mess.system', 'on', true);
  update public.mess_members set user_id = null, role = 'member' where user_id = p_user_id;
  update public.messes set created_by = null where created_by = p_user_id;
  delete from public.join_requests where user_id = p_user_id;
  update public.join_requests set decided_by = null where decided_by = p_user_id;
  update public.months set closed_by = null where closed_by = p_user_id;
  update public.bazar_entries set created_by = null where created_by = p_user_id;
  update public.bazar_entries set approved_by = null where approved_by = p_user_id;
  update public.bills set created_by = null where created_by = p_user_id;
  update public.deposits set created_by = null where created_by = p_user_id;
  update public.deposits set approved_by = null where approved_by = p_user_id;
  update public.mess_invites set created_by = null where created_by = p_user_id;
  update public.audit_log set actor_id = null where actor_id = p_user_id;
  perform set_config('mess.system', 'off', true);
end
$$;

revoke all on function public.anonymize_user(uuid) from anon, authenticated, public;
grant execute on function public.anonymize_user(uuid) to service_role;
