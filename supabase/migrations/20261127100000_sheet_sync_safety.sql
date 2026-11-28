-- 2026-11-27: fixes after 26 Nov, when the app's own sheet sync copied stale tab numbers back into the meals.
-- 1. Only one sync of a month at a time (a short lock), so two syncs can't mistake each other's writes for
--    someone editing the tab by hand.
-- 2. A month is marked changed with the time of its LATEST change. It kept the first time before, so a change
--    made while a sync was running could be cleared with it and never reach the sheet.
-- 3. What the app last wrote is kept, so only cells a person really changed are brought back from the tab.

alter table public.sheet_sync_state
  add column sync_lock_until timestamptz,
  add column last_rows jsonb;

create or replace function private.mark_sheet_dirty() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  j jsonb := to_jsonb(coalesce(new, old));
  v_mess uuid := case when tg_table_name = 'messes' then (j ->> 'id')::uuid else (j ->> 'mess_id')::uuid end;
begin
  if not exists (select 1 from public.messes where id = v_mess and sheet_id is not null) then
    return null;
  end if;
  if j ? 'month_id' or tg_table_name = 'months' then
    insert into public.sheet_sync_state (month_id, mess_id, dirty_since)
    values (case when tg_table_name = 'months' then (j ->> 'id')::uuid else (j ->> 'month_id')::uuid end, v_mess, now())
    on conflict (month_id) do update set dirty_since = now();
  else
    -- Names or settings changed: every open month shows them.
    insert into public.sheet_sync_state (month_id, mess_id, dirty_since)
    select id, v_mess, now() from public.months where mess_id = v_mess and status = 'open'
    on conflict (month_id) do update set dirty_since = now();
  end if;
  return null;
end
$$;
revoke all on function private.mark_sheet_dirty() from anon, authenticated, public;

-- True: this caller may sync the month now (lock held up to 2 minutes, released by the caller).
-- False: another sync is running; the month stays marked changed, so the retry job syncs it again after.
create function public.claim_sheet_sync(p_month_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.sheet_sync_state (month_id, mess_id)
  select id, mess_id from public.months where id = p_month_id
  on conflict (month_id) do nothing;
  update public.sheet_sync_state set sync_lock_until = now() + interval '2 minutes'
  where month_id = p_month_id and (sync_lock_until is null or sync_lock_until < now());
  if found then
    return true;
  end if;
  update public.sheet_sync_state set dirty_since = now() where month_id = p_month_id;
  return false;
end
$$;
revoke all on function public.claim_sheet_sync(uuid) from anon, authenticated, public;
grant execute on function public.claim_sheet_sync(uuid) to service_role;
