-- 2026-11-27: the user's Google Sheet is the source of truth, and it holds future-dated bazar and deposits
-- (written on later dates when the paper-style list ran out of room). They count in the month again, so the
-- "no future date" rule of 25 Nov goes.
drop trigger if exists a_no_future on public.bazar_entries;
drop trigger if exists a_no_future on public.deposits;
drop function if exists private.no_future_date();

-- The group link may carry WhatsApp's own parameters (…?s=cl&p=a&iam=2).
alter table public.messes drop constraint if exists messes_whatsapp_link_check;
alter table public.messes add constraint messes_whatsapp_link_check
  check (whatsapp_link is null or whatsapp_link ~ '^https://(chat\.whatsapp\.com|wa\.me)/[A-Za-z0-9/?=&_-]{4,200}$');

-- Changes read from the mess's Google Sheet (the source of truth), applied in one go or not at all. The server
-- works out what changed (src/lib/sheets/truth.ts) and calls this with the service key; there's no signed-in
-- person, so it runs as the system. Entries are changed in place, so TrxIDs, receipts, approvals and bill
-- payments the sheet doesn't hold are kept.
--   meals:           [{member, date, b, d, gb, gd}]        set (and counted from now on)
--   bazar_update:    [{id, date, amount, note, shoppers}]
--   bazar_insert:    [{key, date, amount, note, shoppers}]  → result.bazar[key] = new id
--   bazar_delete:    [id]
--   deposit_update:  [{id, amount}]
--   deposit_insert:  [{member, date, amount, type, note}]
--   deposit_delete:  [id]
--   bill_shares:     [{bill_id, shares: {member: poisha}}]  (the bill's amount becomes their sum)
create function public.apply_sheet_sync(p_mess_id uuid, p_month_id uuid, p_changes jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_first date;
  v_last date;
  x jsonb;
  v_id uuid;
  v_ids jsonb := '{}'::jsonb;
  v_sum bigint;
begin
  select make_date(year, month, 1) into v_first from public.months
  where id = p_month_id and mess_id = p_mess_id and status = 'open';
  if v_first is null then
    raise exception 'month_closed';
  end if;
  v_last := (v_first + interval '1 month - 1 day')::date;
  -- Every date stays inside this month.
  if exists (
    select 1 from jsonb_array_elements(
      coalesce(p_changes -> 'meals', '[]') || coalesce(p_changes -> 'bazar_update', '[]')
      || coalesce(p_changes -> 'bazar_insert', '[]') || coalesce(p_changes -> 'deposit_insert', '[]')) e
    where (e ->> 'date')::date not between v_first and v_last) then
    raise exception 'invalid';
  end if;
  perform set_config('mess.system', 'on', true);

  for x in select * from jsonb_array_elements(coalesce(p_changes -> 'meals', '[]')) loop
    update public.meals
    set breakfast = (x ->> 'b')::numeric, dinner = (x ->> 'd')::numeric,
        guest_breakfast = (x ->> 'gb')::int, guest_dinner = (x ->> 'gd')::int,
        breakfast_set = true, dinner_set = true
    where mess_id = p_mess_id and month_id = p_month_id
      and member_id = (x ->> 'member')::uuid and date = (x ->> 'date')::date;
  end loop;

  for x in select * from jsonb_array_elements(coalesce(p_changes -> 'bazar_update', '[]')) loop
    update public.bazar_entries
    set date = (x ->> 'date')::date, amount_poisha = (x ->> 'amount')::bigint,
        note = nullif(left(trim(x ->> 'note'), 300), ''),
        shopper_ids = coalesce((select array_agg(s::uuid) from jsonb_array_elements_text(x -> 'shoppers') s), '{}')
    where id = (x ->> 'id')::uuid and mess_id = p_mess_id and month_id = p_month_id;
  end loop;
  for x in select * from jsonb_array_elements(coalesce(p_changes -> 'bazar_insert', '[]')) loop
    insert into public.bazar_entries (mess_id, date, amount_poisha, note, shopper_ids)
    values (p_mess_id, (x ->> 'date')::date, (x ->> 'amount')::bigint, nullif(left(trim(x ->> 'note'), 300), ''),
            coalesce((select array_agg(s::uuid) from jsonb_array_elements_text(x -> 'shoppers') s), '{}'))
    returning id into v_id;
    v_ids := v_ids || jsonb_build_object(x ->> 'key', v_id);
  end loop;
  delete from public.bazar_entries
  where mess_id = p_mess_id and month_id = p_month_id
    and id in (select s::uuid from jsonb_array_elements_text(coalesce(p_changes -> 'bazar_delete', '[]')) s);

  for x in select * from jsonb_array_elements(coalesce(p_changes -> 'deposit_update', '[]')) loop
    update public.deposits set amount_poisha = (x ->> 'amount')::bigint
    where id = (x ->> 'id')::uuid and mess_id = p_mess_id and month_id = p_month_id;
  end loop;
  insert into public.deposits (mess_id, member_id, date, amount_poisha, type, method, note)
  select p_mess_id, (e ->> 'member')::uuid, (e ->> 'date')::date, (e ->> 'amount')::bigint,
         (e ->> 'type')::public.deposit_type, 'cash', nullif(e ->> 'note', '')
  from jsonb_array_elements(coalesce(p_changes -> 'deposit_insert', '[]')) e;
  delete from public.deposits
  where mess_id = p_mess_id and month_id = p_month_id
    and id in (select s::uuid from jsonb_array_elements_text(coalesce(p_changes -> 'deposit_delete', '[]')) s);

  for x in select * from jsonb_array_elements(coalesce(p_changes -> 'bill_shares', '[]')) loop
    select coalesce(sum(value::bigint), 0) into v_sum from jsonb_each_text(x -> 'shares');
    if v_sum <= 0 or exists (select 1 from jsonb_each_text(x -> 'shares') where value::bigint < 0) then
      raise exception 'invalid';
    end if;
    update public.bills set amount_poisha = v_sum, split = 'custom'
    where id = (x ->> 'bill_id')::uuid and mess_id = p_mess_id and month_id = p_month_id;
    if not found then
      raise exception 'invalid';
    end if;
    delete from public.bill_shares where bill_id = (x ->> 'bill_id')::uuid;
    insert into public.bill_shares (bill_id, mess_id, month_id, member_id, amount_poisha)
    select (x ->> 'bill_id')::uuid, p_mess_id, p_month_id, key::uuid, value::bigint
    from jsonb_each_text(x -> 'shares') where value::bigint > 0;
  end loop;

  perform set_config('mess.system', 'off', true);
  return jsonb_build_object('bazar', v_ids);
end
$$;
revoke all on function public.apply_sheet_sync(uuid, uuid, jsonb) from anon, authenticated, public;
grant execute on function public.apply_sheet_sync(uuid, uuid, jsonb) to service_role;

-- The sheet's own results disagreeing with the app's (null = they match), shown to managers.
alter table public.messes add column sheet_check text check (char_length(sheet_check) <= 1000);
