-- Google Sheets mirror: any change marks the affected month as needing a sync.

alter table public.sheet_sync_state add column next_try_at timestamptz; -- backoff after a failure

create function private.mark_sheet_dirty() returns trigger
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
    on conflict (month_id) do update set dirty_since = coalesce(public.sheet_sync_state.dirty_since, now());
  else
    -- Names or settings changed: every open month shows them.
    insert into public.sheet_sync_state (month_id, mess_id, dirty_since)
    select id, v_mess, now() from public.months where mess_id = v_mess and status = 'open'
    on conflict (month_id) do update set dirty_since = coalesce(public.sheet_sync_state.dirty_since, now());
  end if;
  return null;
end
$$;

create trigger y_sheet_dirty after insert or update or delete on public.meals
  for each row execute function private.mark_sheet_dirty();
create trigger y_sheet_dirty after insert or update or delete on public.bazar_entries
  for each row execute function private.mark_sheet_dirty();
create trigger y_sheet_dirty after insert or update or delete on public.bills
  for each row execute function private.mark_sheet_dirty();
create trigger y_sheet_dirty after insert or update or delete on public.deposits
  for each row execute function private.mark_sheet_dirty();
create trigger y_sheet_dirty after insert or update or delete on public.opening_balances
  for each row execute function private.mark_sheet_dirty();
create trigger y_sheet_dirty after update on public.months
  for each row execute function private.mark_sheet_dirty();
create trigger y_sheet_dirty after insert or update on public.mess_members
  for each row execute function private.mark_sheet_dirty();
create trigger y_sheet_dirty after update of name on public.messes
  for each row execute function private.mark_sheet_dirty();

-- Connecting or disconnecting the sheet (service role, after the server checked the manager),
-- so the activity log shows who did it.
create function public.set_mess_sheet(p_mess_id uuid, p_actor uuid, p_sheet_id text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.mess_members
    where mess_id = p_mess_id and user_id = p_actor and role = 'manager' and left_on is null
  ) then
    raise exception 'not_manager';
  end if;
  perform set_config('mess.actor', p_actor::text, true);
  update public.messes
  set sheet_id = p_sheet_id,
      sheet_status = case when p_sheet_id is null then 'disconnected' else 'connected' end,
      sheet_error = null
  where id = p_mess_id;
  if p_sheet_id is null then
    delete from public.sheet_sync_state where mess_id = p_mess_id;
  end if;
end
$$;

revoke all on function public.set_mess_sheet(uuid, uuid, text) from anon, authenticated, public;
grant execute on function public.set_mess_sheet(uuid, uuid, text) to service_role;
