-- Security review: log_sign_in could be called in a loop to flood a mess's Activity page.
-- Now at most one "signed in" entry per person per minute, and only for people in a mess (nobody else sees them).
create or replace function public.log_sign_in() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_mess uuid;
begin
  if v_uid is null then
    return;
  end if;
  select mess_id into v_mess from public.mess_members
  where user_id = v_uid and (left_on is null or left_on >= public.dhaka_today())
  limit 1;
  if v_mess is null or exists (
    select 1 from public.audit_log
    where mess_id = v_mess and actor_id = v_uid and table_name = 'auth'
      and created_at > now() - interval '1 minute'
  ) then
    return;
  end if;
  insert into public.audit_log (mess_id, actor_id, table_name, action)
  values (v_mess, v_uid, 'auth', 'SIGN_IN');
end
$$;
