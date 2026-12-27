-- 2026-12-27: undo for deletes, and a small error log the owner can see.

-- ---------------------------------------------------------------- 1. undo a delete
-- undo_delete puts a row back exactly as the activity log kept it. While it runs, 'mess.restore' is on and these two
-- triggers leave the row alone (they normally stamp the creator, and approve a manager's entries at once).
create or replace function private.entry_status() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_manager boolean := private.is_system() or private.is_mess_manager(new.mess_id);
begin
  if tg_op = 'INSERT' then
    if current_setting('mess.restore', true) = 'on' then
      return new;
    end if;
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
    -- Recurring copies (system mode) and undone deletes keep the original creator; everyone else is recorded as themselves.
    if not private.is_system() and current_setting('mess.restore', true) is distinct from 'on' then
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

-- Only the person who deleted it, for 10 minutes, and only while they are still in the mess. The closed-month guard
-- still applies. A bill comes back with its shares and payments: they were deleted (and logged) in the same moment.
create function public.undo_delete(p_table text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_log public.audit_log;
begin
  select * into v_log from public.audit_log
  where table_name = p_table and row_id = p_id and action = 'DELETE'
    and p_table in ('bazar_entries', 'deposits', 'bills', 'bill_payments')
    and actor_id = (select auth.uid()) and created_at > now() - interval '10 minutes'
  order by id desc limit 1;
  if v_log.id is null then
    raise exception 'undo_expired';
  end if;
  if private.my_member_id(v_log.mess_id) is null then
    raise exception 'not_member';
  end if;

  perform set_config('mess.restore', 'on', true);
  if p_table = 'bazar_entries' then
    insert into public.bazar_entries select (jsonb_populate_record(null::public.bazar_entries, v_log.old)).*;
  elsif p_table = 'deposits' then
    insert into public.deposits select (jsonb_populate_record(null::public.deposits, v_log.old)).*;
  elsif p_table = 'bill_payments' then
    insert into public.bill_payments select (jsonb_populate_record(null::public.bill_payments, v_log.old)).*;
  else
    insert into public.bills select (jsonb_populate_record(null::public.bills, v_log.old)).*;
    insert into public.bill_shares
      select (jsonb_populate_record(null::public.bill_shares, l.old)).* from public.audit_log l
      where l.mess_id = v_log.mess_id and l.created_at = v_log.created_at and l.action = 'DELETE'
        and l.table_name = 'bill_shares' and l.old ->> 'bill_id' = p_id::text;
    insert into public.bill_payments
      select (jsonb_populate_record(null::public.bill_payments, l.old)).* from public.audit_log l
      where l.mess_id = v_log.mess_id and l.created_at = v_log.created_at and l.action = 'DELETE'
        and l.table_name = 'bill_payments' and l.old ->> 'bill_id' = p_id::text;
  end if;
  perform set_config('mess.restore', 'off', true);
end
$$;
revoke all on function public.undo_delete(text, uuid) from anon, authenticated, public;
grant execute on function public.undo_delete(text, uuid) to authenticated;

-- ---------------------------------------------------------------- 2. error log
-- One row per kind of error. Written and read by the server only (service role); /admin lists it and /api/health
-- fails while a new kind is under an hour old, which makes the uptime check email the owner.
create table public.app_errors (
  place text not null check (char_length(place) <= 120),
  message text not null check (char_length(message) <= 400),
  count int not null default 1,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (place, message)
);
alter table public.app_errors enable row level security;
revoke all on public.app_errors from anon, authenticated;

create function public.log_app_error(p_place text, p_message text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- A flood of different messages must not fill the database.
  if (select count(*) from public.app_errors where first_seen > now() - interval '1 day') >= 200 then
    return;
  end if;
  insert into public.app_errors as e (place, message) values (left(p_place, 120), left(p_message, 400))
  on conflict (place, message) do update
  set count = e.count + 1,
      last_seen = now(),
      -- Quiet for a day, then back: that's news again.
      first_seen = case when e.last_seen < now() - interval '1 day' then now() else e.first_seen end;
  delete from public.app_errors where last_seen < now() - interval '30 days';
end
$$;
revoke all on function public.log_app_error(text, text) from anon, authenticated, public;
grant execute on function public.log_app_error(text, text) to service_role;
