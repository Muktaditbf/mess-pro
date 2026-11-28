-- 2026-11-27: bills aren't copied into a new month (the user wants December's bills empty until a manager enters
-- them), so a bill typed into an empty bill block of the sheet creates the month's bill of that kind.
create or replace function public.apply_sheet_sync(p_mess_id uuid, p_month_id uuid, p_changes jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_first date;
  v_last date;
  x jsonb;
  v_id uuid;
  v_ids jsonb := '{}'::jsonb;
  v_sum bigint;
  v_category uuid;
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

  -- A bill typed into an empty bill block (bills aren't copied into a new month; managers enter them).
  for x in select * from jsonb_array_elements(coalesce(p_changes -> 'bill_insert', '[]')) loop
    select coalesce(sum(value::bigint), 0) into v_sum from jsonb_each_text(x -> 'shares');
    if v_sum <= 0 or exists (select 1 from jsonb_each_text(x -> 'shares') where value::bigint < 0) then
      raise exception 'invalid';
    end if;
    v_category := null;
    if x ->> 'key' is not null then
      select id into v_category from public.bill_categories where mess_id = p_mess_id and key = x ->> 'key';
    end if;
    if v_category is null then
      select id into v_category from public.bill_categories
      where mess_id = p_mess_id and lower(name) = lower(trim(x ->> 'title'));
    end if;
    if v_category is null then
      insert into public.bill_categories (mess_id, name)
      values (p_mess_id, left(trim(coalesce(x ->> 'title', 'Bill')), 40))
      returning id into v_category;
    end if;
    insert into public.bills (mess_id, month_id, category_id, amount_poisha, paid_by_member_id, recurring, split)
    values (p_mess_id, p_month_id, v_category, v_sum, nullif(x ->> 'collector', '')::uuid, false, 'custom')
    returning id into v_id;
    insert into public.bill_shares (bill_id, mess_id, month_id, member_id, amount_poisha)
    select v_id, p_mess_id, p_month_id, key::uuid, value::bigint
    from jsonb_each_text(x -> 'shares') where value::bigint > 0;
  end loop;

  perform set_config('mess.system', 'off', true);
  return jsonb_build_object('bazar', v_ids);
end
$$;
