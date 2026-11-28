-- Hardening from the 2026-11-25 audit.

-- 1. Joining by code is throttled: at most 10 tries per person in 10 minutes. A wrong code now returns null
--    instead of raising, so the failed try is still counted (a raise would roll the count back).
create table private.join_attempts (
  user_id uuid not null,
  at timestamptz not null default now()
);
create index join_attempts_user_at on private.join_attempts (user_id, at);
revoke all on private.join_attempts from anon, authenticated, public;

create or replace function public.request_join(p_code text, p_display_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_mess public.messes;
begin
  if v_uid is null then
    raise exception 'not_signed_in';
  end if;
  delete from private.join_attempts where user_id = v_uid and at < now() - interval '1 day';
  if (select count(*) from private.join_attempts
      where user_id = v_uid and at > now() - interval '10 minutes') >= 10 then
    raise exception 'too_many_attempts';
  end if;
  insert into private.join_attempts (user_id) values (v_uid);

  select * into v_mess from public.messes where invite_code = upper(trim(p_code)) and not disabled;
  if v_mess.id is null then
    return null; -- wrong code (the app shows invalid_code)
  end if;
  if exists (select 1 from public.mess_members where user_id = v_uid and left_on is null) then
    raise exception 'already_in_mess';
  end if;
  -- One pending request at a time: a new request replaces an older one.
  delete from public.join_requests where user_id = v_uid and status = 'pending';
  insert into public.join_requests (mess_id, user_id, display_name)
  values (v_mess.id, v_uid, trim(p_display_name));
  return v_mess.name;
end
$$;

-- 2. Invited emails are for managers only (mess_invites RLS), but every member can read the activity log.
--    Keep emails out of audit rows, and remove the ones already there.
create or replace function private.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  j jsonb := to_jsonb(coalesce(new, old));
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
begin
  if private.is_system() then
    return null;
  end if;
  if tg_table_name = 'mess_invites' then
    v_old := v_old - 'email';
    v_new := v_new - 'email';
  end if;
  insert into public.audit_log (mess_id, actor_id, table_name, row_id, action, old, new)
  values (
    case when tg_table_name = 'messes' then (j ->> 'id')::uuid else (j ->> 'mess_id')::uuid end,
    private.current_actor(),
    tg_table_name,
    (j ->> 'id')::uuid,
    tg_op,
    v_old,
    v_new
  );
  return null;
end
$$;

update public.audit_log
set old = old - 'email', new = new - 'email'
where table_name = 'mess_invites';

-- 3. Trigger functions added after the core schema kept PUBLIC execute. They're only ever run by their
--    triggers (which don't need it), so take it away like the core schema does.
revoke all on function private.invite_defaults() from anon, authenticated, public;
revoke all on function private.mark_sheet_dirty() from anon, authenticated, public;
revoke all on function private.member_defaults() from anon, authenticated, public;
revoke all on function private.check_shoppers() from anon, authenticated, public;
