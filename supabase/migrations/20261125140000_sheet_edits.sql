-- Meal changes typed into the app's Google Sheet tab are brought into the app automatically (2026-11-25, the
-- user's request: only the owner and managers edit the sheet). The server applies them with apply_import and no
-- person as the actor (shown as "Mess Pro" in Activity). apply_import stays service-role only.
create or replace function public.apply_import(p_mess_id uuid, p_month_id uuid, p_actor uuid, p_plan jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  mo public.months;
  v_ids jsonb := '{}'::jsonb; -- "new:0" → member id
  v_item jsonb;
  v_id uuid;
  v_bill uuid;
  v_category uuid;
  v_prev_system text := current_setting('mess.system', true);
begin
  select * into mo from public.months where id = p_month_id and mess_id = p_mess_id for update;
  if mo.id is null then
    raise exception 'not_allowed';
  end if;
  if mo.status <> 'open' then
    raise exception 'month_closed';
  end if;
  if p_actor is not null and not exists (
    select 1 from public.mess_members
    where mess_id = p_mess_id and user_id = p_actor and role = 'manager' and left_on is null
  ) then
    raise exception 'not_manager';
  end if;

  if p_actor is not null then
    perform set_config('mess.actor', p_actor::text, true);
  end if;

  -- New members (no account), added like the manager would add them: logged, meal rows generated.
  for v_item in select * from jsonb_array_elements(coalesce(p_plan -> 'new_members', '[]'::jsonb)) loop
    insert into public.mess_members (mess_id, display_name, joined_on)
    values (p_mess_id, trim(v_item ->> 'name'), (v_item ->> 'joined_on')::date)
    returning id into v_id;
    v_ids := v_ids || jsonb_build_object(v_item ->> 'key', v_id);
  end loop;

  -- Everything below is one import, described by a single activity entry at the end.
  perform set_config('mess.system', 'on', true);

  for v_item in select * from jsonb_array_elements(coalesce(p_plan -> 'joined_on', '[]'::jsonb)) loop
    update public.mess_members set joined_on = (v_item ->> 'joined_on')::date
    where id = private.import_member(v_item ->> 'member', v_ids, p_mess_id);
  end loop;

  for v_item in select * from jsonb_array_elements(coalesce(p_plan -> 'meals', '[]'::jsonb)) loop
    v_id := private.import_member(v_item ->> 'member', v_ids, p_mess_id);
    insert into public.meals (mess_id, month_id, member_id, date, breakfast, dinner, guest_breakfast, guest_dinner)
    values (p_mess_id, mo.id, v_id, (v_item ->> 'date')::date, (v_item ->> 'b')::numeric, (v_item ->> 'd')::numeric,
            (v_item ->> 'gb')::int, (v_item ->> 'gd')::int)
    on conflict (member_id, date) do update
    set breakfast = excluded.breakfast, dinner = excluded.dinner,
        guest_breakfast = excluded.guest_breakfast, guest_dinner = excluded.guest_dinner, updated_at = now();
  end loop;

  if p_plan -> 'deposits' is not null and jsonb_typeof(p_plan -> 'deposits') = 'array' then
    delete from public.deposits where month_id = mo.id and import_key is not null;
    insert into public.deposits (mess_id, member_id, date, amount_poisha, type, method, status, import_key,
                                 created_by)
    select p_mess_id, private.import_member(d ->> 'member', v_ids, p_mess_id), (d ->> 'date')::date,
           (d ->> 'amount')::bigint, coalesce(d ->> 'type', 'deposit')::public.deposit_type, 'cash', 'approved',
           'import', p_actor
    from jsonb_array_elements(p_plan -> 'deposits') d;
  end if;

  if p_plan -> 'bazar' is not null and jsonb_typeof(p_plan -> 'bazar') = 'array' then
    delete from public.bazar_entries where month_id = mo.id and import_key is not null;
    insert into public.bazar_entries (mess_id, date, amount_poisha, note, shopper_ids, status, import_key, created_by)
    select p_mess_id, (b ->> 'date')::date, (b ->> 'amount')::bigint, nullif(left(trim(b ->> 'note'), 300), ''),
           coalesce((select array_agg(private.import_member(s, v_ids, p_mess_id))
                     from jsonb_array_elements_text(b -> 'shoppers') s), '{}'),
           'approved', 'import', p_actor
    from jsonb_array_elements(p_plan -> 'bazar') b;
  end if;

  if p_plan -> 'bills' is not null and jsonb_typeof(p_plan -> 'bills') = 'array' then
    delete from public.bills where month_id = mo.id and import_key is not null; -- shares and payments go with them
    for v_item in select * from jsonb_array_elements(p_plan -> 'bills') loop
      v_category := null;
      if v_item ->> 'category_key' is not null then
        select id into v_category from public.bill_categories
        where mess_id = p_mess_id and key = v_item ->> 'category_key';
      end if;
      if v_category is null then
        select id into v_category from public.bill_categories
        where mess_id = p_mess_id and lower(name) = lower(trim(v_item ->> 'category_name'));
      end if;
      if v_category is null then
        insert into public.bill_categories (mess_id, name)
        values (p_mess_id, left(trim(coalesce(v_item ->> 'category_name', 'Bill')), 40))
        returning id into v_category;
      end if;
      insert into public.bills (mess_id, month_id, category_id, amount_poisha, paid_by_member_id, recurring, split,
                                import_key, created_by)
      values (p_mess_id, mo.id, v_category, (v_item ->> 'amount')::bigint,
              private.import_member(v_item ->> 'collector', v_ids, p_mess_id), false,
              case when v_item -> 'shares' is null or v_item -> 'shares' = '{}'::jsonb then 'days' else 'custom' end,
              'import', p_actor)
      returning id into v_bill;
      insert into public.bill_shares (bill_id, mess_id, month_id, member_id, amount_poisha)
      select v_bill, p_mess_id, mo.id, private.import_member(s.key, v_ids, p_mess_id), s.value::bigint
      from jsonb_each_text(coalesce(v_item -> 'shares', '{}'::jsonb)) s
      where s.value::bigint > 0;
      if (v_item ->> 'paid')::boolean then
        insert into public.bill_payments (mess_id, month_id, bill_id, member_id, amount_poisha, paid_on, status,
                                          import_key, created_by)
        select p_mess_id, mo.id, v_bill, private.import_member(s.key, v_ids, p_mess_id), s.value::bigint,
               least(public.dhaka_today(), (make_date(mo.year, mo.month, 1) + interval '1 month - 1 day')::date),
               'approved', 'import', p_actor
        from jsonb_each_text(coalesce(v_item -> 'shares', '{}'::jsonb)) s
        where s.value::bigint > 0;
      end if;
    end loop;
  end if;

  insert into public.member_aliases (mess_id, alias, member_id)
  select p_mess_id, lower(trim(a ->> 'alias')), private.import_member(a ->> 'member', v_ids, p_mess_id)
  from jsonb_array_elements(coalesce(p_plan -> 'aliases', '[]'::jsonb)) a
  where char_length(trim(a ->> 'alias')) between 1 and 60
  on conflict (mess_id, alias) do update set member_id = excluded.member_id;

  perform set_config('mess.system', coalesce(v_prev_system, 'off'), true);
  insert into public.audit_log (mess_id, actor_id, table_name, row_id, action, new)
  values (p_mess_id, p_actor, 'imports', mo.id, 'IMPORT',
          jsonb_build_object('year', mo.year, 'month', mo.month, 'source', p_plan ->> 'source')
            || coalesce(p_plan -> 'summary', '{}'::jsonb));
end
$$;
