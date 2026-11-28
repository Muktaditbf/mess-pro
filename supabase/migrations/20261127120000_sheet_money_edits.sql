-- 2026-11-27: the Google Sheet is edited by managers only (the user's rule), so money edits made there come into
-- the app by themselves, like meal edits: the date, amount and description of an existing bazar row, and the date
-- and amount of an existing deposit row. Adding or removing rows stays in the app (the tab has no row ids, so a
-- new or missing row can't be matched safely). And the app checks connected sheets every minute.

-- Which entry each money row of the tab came from, as written last time: { "<row index>": {kind, id} }.
alter table public.sheet_sync_state add column last_refs jsonb;

-- Applies checked edits from the tab (the server checks dates, amounts and the tab's layout first). Only rows of
-- this mess and month; the date stays inside the month. Runs as the system (the sheet has no signed-in person).
create function public.apply_sheet_money_edits(p_mess_id uuid, p_month_id uuid, p_edits jsonb)
returns int
language plpgsql security definer set search_path = '' as $$
declare
  e jsonb;
  v_first date;
  v_last date;
  v_date date;
  v_amount bigint;
  v_count int := 0;
begin
  select make_date(year, month, 1) into v_first from public.months
  where id = p_month_id and mess_id = p_mess_id and status = 'open';
  if v_first is null then
    raise exception 'month_closed';
  end if;
  v_last := (v_first + interval '1 month - 1 day')::date;
  perform set_config('mess.system', 'on', true);
  for e in select * from jsonb_array_elements(coalesce(p_edits, '[]'::jsonb)) loop
    v_date := (e ->> 'date')::date;
    v_amount := (e ->> 'amount')::bigint;
    if v_date < v_first or v_date > v_last or v_amount <= 0 or v_amount > 1000000000 then
      raise exception 'invalid';
    end if;
    if e ->> 'kind' = 'bazar' then
      update public.bazar_entries
      set date = v_date, amount_poisha = v_amount, note = nullif(left(e ->> 'note', 300), '')
      where id = (e ->> 'id')::uuid and mess_id = p_mess_id and month_id = p_month_id;
    elsif e ->> 'kind' = 'deposit' then
      update public.deposits
      set date = v_date, amount_poisha = v_amount
      where id = (e ->> 'id')::uuid and mess_id = p_mess_id and month_id = p_month_id;
    else
      raise exception 'invalid';
    end if;
    if found then
      v_count := v_count + 1;
    end if;
  end loop;
  perform set_config('mess.system', 'off', true);
  return v_count;
end
$$;
revoke all on function public.apply_sheet_money_edits(uuid, uuid, jsonb) from anon, authenticated, public;
grant execute on function public.apply_sheet_money_edits(uuid, uuid, jsonb) to service_role;

-- The sheets job runs every minute (was every 2), where pg_cron has it (production; set up in docs/SELF-HOSTING.md).
do $$
begin
  -- Nested and dynamic: cron.job doesn't exist where pg_cron isn't installed (local), and SQL may read both
  -- sides of an "and".
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    execute $q$
      select cron.alter_job(jobid, schedule := '* * * * *')
      from cron.job where jobname = 'mess-pro-sheets-retry'
    $q$;
  end if;
end
$$;
