-- 2026-11-25, the user's rules:
-- 1. A meal nobody chose counts only once it locks (then it's the person's regular meal). A meal someone set
--    (manager, approved member request, import, away plan) counts straight away, even for a future day.
-- 2. Bazar and deposits can't be dated after today. Existing ones are moved to today.
-- 3. A WhatsApp group link per mess, and removing members.

-- ---------------------------------------------------------------- 1. set flags
alter table public.meals
  add column breakfast_set boolean not null default false,
  add column dinner_set boolean not null default false;

-- The backfill runs in system mode: the meal guard would refuse it otherwise.
select set_config('mess.system', 'on', true);
-- Future rows that differ from the person's regular meals were chosen by someone (sheet import, an edit).
update public.meals ml
set breakfast_set = ml.breakfast <> mm.default_breakfast::int,
    dinner_set = ml.dinner <> mm.default_dinner::int
from public.mess_members mm
where mm.id = ml.member_id and ml.date >= public.dhaka_today();
-- Past days are locked, so they count anyway; mark them set so a later change of regular meals never touches them.
update public.meals set breakfast_set = true, dinner_set = true where date < public.dhaka_today();
select set_config('mess.system', 'off', true);

-- A manager's change marks the meal as chosen. (Server paths in system mode set the flags themselves.)
create or replace function private.guard_meal_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.mess_id, new.month_id, new.member_id, new.date)
     is distinct from (old.mess_id, old.month_id, old.member_id, old.date) then
    raise exception 'meal_row_immutable';
  end if;
  new.updated_at := now();
  if private.is_system() then
    return new;
  end if;
  if private.is_mess_manager(new.mess_id) then
    if new.breakfast is distinct from old.breakfast then new.breakfast_set := true; end if;
    if new.dinner is distinct from old.dinner then new.dinner_set := true; end if;
    return new;
  end if;
  raise exception 'needs_approval';
end
$$;

-- Changing regular meals rewrites only future meals nobody chose, and doesn't mark them as chosen.
create or replace function private.sync_member_meals() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_month uuid;
  v_prev_system text := current_setting('mess.system', true);
begin
  if tg_op = 'INSERT'
     or (new.joined_on, new.left_on) is distinct from (old.joined_on, old.left_on) then
    perform set_config('mess.system', 'on', true);
    delete from public.meals ml
    using public.months mo
    where ml.month_id = mo.id and mo.status = 'open' and ml.member_id = new.id
      and (ml.date < new.joined_on or (new.left_on is not null and ml.date > new.left_on));
    for v_month in select id from public.months where mess_id = new.mess_id and status = 'open' loop
      perform private.generate_meals(v_month, new.id);
    end loop;
    perform set_config('mess.system', coalesce(v_prev_system, 'off'), true);
  end if;

  if tg_op = 'UPDATE'
     and (new.default_breakfast, new.default_dinner) is distinct from (old.default_breakfast, old.default_dinner) then
    perform set_config('mess.system', 'on', true);
    update public.meals ml set breakfast = new.default_breakfast::int
    from public.months mo, public.messes m
    where ml.month_id = mo.id and mo.status = 'open' and m.id = ml.mess_id and ml.member_id = new.id
      and not ml.breakfast_set
      and now() < ((ml.date - 1) + m.breakfast_cutoff) at time zone 'Asia/Dhaka';
    update public.meals ml set dinner = new.default_dinner::int
    from public.months mo, public.messes m
    where ml.month_id = mo.id and mo.status = 'open' and m.id = ml.mess_id and ml.member_id = new.id
      and not ml.dinner_set
      and now() < (ml.date + m.dinner_cutoff) at time zone 'Asia/Dhaka';
    perform set_config('mess.system', coalesce(v_prev_system, 'off'), true);
  end if;
  return null;
end
$$;

-- Approving a member's request marks what they chose.
create or replace function public.decide_meal_request(p_id uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.meal_requests;
  v_prev_system text := current_setting('mess.system', true);
begin
  select * into r from public.meal_requests where id = p_id for update;
  if r.id is null or not private.is_mess_manager(r.mess_id) then
    raise exception 'not_manager';
  end if;
  if r.status <> 'pending' then
    raise exception 'already_decided';
  end if;
  perform set_config('mess.actor', (select auth.uid())::text, true);
  if p_approve then
    perform set_config('mess.system', 'on', true);
    if r.kind = 'day' then
      if exists (select 1 from public.months mo join public.meals x on x.month_id = mo.id
                 where x.member_id = r.member_id and x.date = r.date and mo.status = 'closed') then
        raise exception 'month_closed';
      end if;
      update public.meals set
        breakfast = coalesce((r.change ->> 'breakfast')::numeric, breakfast),
        dinner = coalesce((r.change ->> 'dinner')::numeric, dinner),
        guest_breakfast = coalesce((r.change ->> 'guest_breakfast')::int, guest_breakfast),
        guest_dinner = coalesce((r.change ->> 'guest_dinner')::int, guest_dinner),
        breakfast_set = breakfast_set or r.change ? 'breakfast',
        dinner_set = dinner_set or r.change ? 'dinner'
      where member_id = r.member_id and date = r.date;
    else
      update public.mess_members set
        default_breakfast = (r.change ->> 'default_breakfast')::boolean,
        default_dinner = (r.change ->> 'default_dinner')::boolean
      where id = r.member_id;
    end if;
    perform set_config('mess.system', coalesce(v_prev_system, 'off'), true);
  end if;
  update public.meal_requests
  set status = case when p_approve then 'approved'::public.entry_status else 'rejected' end,
      decided_by = (select auth.uid()), decided_at = now()
  where id = r.id;
end
$$;

-- Imported cells (from a sheet or edits in the Google Sheet) are chosen values.
create or replace function private.mark_import_meals() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('mess.importing', true) = 'on' then
    new.breakfast_set := true;
    new.dinner_set := true;
  end if;
  return new;
end
$$;
revoke all on function private.mark_import_meals() from anon, authenticated, public;
create trigger a_mark_import before insert or update on public.meals
  for each row execute function private.mark_import_meals();

-- apply_import (latest version, 20261125140000) with imported meal cells marked as chosen.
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

  perform set_config('mess.importing', 'on', true); -- imported cells are chosen values (meals.*_set)
  for v_item in select * from jsonb_array_elements(coalesce(p_plan -> 'meals', '[]'::jsonb)) loop
    v_id := private.import_member(v_item ->> 'member', v_ids, p_mess_id);
    insert into public.meals (mess_id, month_id, member_id, date, breakfast, dinner, guest_breakfast, guest_dinner)
    values (p_mess_id, mo.id, v_id, (v_item ->> 'date')::date, (v_item ->> 'b')::numeric, (v_item ->> 'd')::numeric,
            (v_item ->> 'gb')::int, (v_item ->> 'gd')::int)
    on conflict (member_id, date) do update
    set breakfast = excluded.breakfast, dinner = excluded.dinner,
        guest_breakfast = excluded.guest_breakfast, guest_dinner = excluded.guest_dinner, updated_at = now();
  end loop;

  perform set_config('mess.importing', 'off', true);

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

-- ---------------------------------------------------------------- 2. no money in the future
create or replace function private.no_future_date() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.date > public.dhaka_today() then
    raise exception 'future_date';
  end if;
  return new;
end
$$;
revoke all on function private.no_future_date() from anon, authenticated, public;

do $$
begin
  perform set_config('mess.system', 'on', true);
  -- The user chose 25 Nov for the rows imported that day with later dates (26–30 Nov); anything else in the
  -- future goes to today.
  update public.bazar_entries set date = '2026-11-25'
  where date > '2026-11-25' and date <= '2026-11-30' and created_at < '2026-11-25T18:00:00Z';
  update public.deposits set date = '2026-11-25'
  where date > '2026-11-25' and date <= '2026-11-30' and created_at < '2026-11-25T18:00:00Z';
  update public.bazar_entries set date = public.dhaka_today() where date > public.dhaka_today();
  update public.deposits set date = public.dhaka_today() where date > public.dhaka_today();
  perform set_config('mess.system', 'off', true);
end
$$;

create trigger a_no_future before insert or update of date on public.bazar_entries
  for each row execute function private.no_future_date();
create trigger a_no_future before insert or update of date on public.deposits
  for each row execute function private.no_future_date();

-- ---------------------------------------------------------------- 3. WhatsApp group, removing members
alter table public.messes add column whatsapp_link text
  check (whatsapp_link is null or whatsapp_link ~ '^https://(chat\.whatsapp\.com|wa\.me)/[A-Za-z0-9/?=_-]{4,200}$');
grant update (whatsapp_link) on public.messes to authenticated;

-- Removes a member (managers). Nobody recorded anything for them: the row goes. Otherwise their last day is
-- today, so their history and final balance stay.
create function public.remove_member(p_member_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  m public.mess_members;
  v_has_history boolean;
begin
  select * into m from public.mess_members where id = p_member_id;
  if m.id is null or not private.is_mess_manager(m.mess_id) then
    raise exception 'not_manager';
  end if;
  if m.role = 'manager' and not exists (
    select 1 from public.mess_members
    where mess_id = m.mess_id and id <> m.id and role = 'manager' and left_on is null
  ) then
    raise exception 'last_manager';
  end if;
  v_has_history :=
    exists (select 1 from public.meals where member_id = m.id and date < public.dhaka_today()
            and breakfast + dinner + guest_breakfast + guest_dinner > 0)
    or exists (select 1 from public.deposits where member_id = m.id)
    or exists (select 1 from public.bazar_entries where paid_by_member_id = m.id or m.id = any(shopper_ids))
    or exists (select 1 from public.bills where paid_by_member_id = m.id)
    or exists (select 1 from public.bill_shares where member_id = m.id)
    or exists (select 1 from public.bill_payments where member_id = m.id)
    or exists (select 1 from public.opening_balances where member_id = m.id and amount_poisha <> 0);
  perform set_config('mess.actor', (select auth.uid())::text, true);
  if v_has_history then
    update public.mess_members set left_on = public.dhaka_today() where id = m.id;
    return 'left';
  end if;
  perform set_config('mess.system', 'on', true); -- the meal rows go with the member
  delete from public.meals where member_id = m.id;
  delete from public.meal_requests where member_id = m.id;
  delete from public.member_aliases where member_id = m.id;
  delete from public.mess_invites where member_id = m.id;
  delete from public.bazar_duty where member_id = m.id;
  perform set_config('mess.system', 'off', true);
  delete from public.mess_members where id = m.id;
  return 'deleted';
end
$$;
revoke all on function public.remove_member(uuid) from anon, authenticated, public;
grant execute on function public.remove_member(uuid) to authenticated;

-- The month's JSON carries the set flags (counting rule in src/lib/month-report).
create or replace function private.month_json(p_month_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', mm.id, 'display_name', mm.display_name, 'role', mm.role, 'user_id', mm.user_id,
        'joined_on', mm.joined_on, 'left_on', mm.left_on) order by mm.sort_order, mm.joined_on, mm.id)
      from public.mess_members mm where mm.mess_id = mo.mess_id), '[]'::jsonb),
    'meals', coalesce((
      select jsonb_agg(jsonb_build_object(
        'member_id', x.member_id, 'date', x.date, 'breakfast', x.breakfast, 'dinner', x.dinner,
        'guest_breakfast', x.guest_breakfast, 'guest_dinner', x.guest_dinner,
        'breakfast_set', x.breakfast_set, 'dinner_set', x.dinner_set) order by x.date, x.member_id)
      from public.meals x where x.month_id = mo.id), '[]'::jsonb),
    'bazar', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', b.id, 'date', b.date, 'amount_poisha', b.amount_poisha, 'note', b.note,
        'paid_by_member_id', b.paid_by_member_id, 'status', b.status, 'created_by', b.created_by,
        'receipt_path', b.receipt_path, 'shopper_ids', b.shopper_ids, 'import_key', b.import_key)
        order by b.date desc, b.created_at desc)
      from public.bazar_entries b where b.month_id = mo.id), '[]'::jsonb),
    'bills', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', b.id, 'category_id', b.category_id, 'amount_poisha', b.amount_poisha, 'note', b.note,
        'paid_by_member_id', b.paid_by_member_id, 'recurring', b.recurring, 'split', b.split,
        'import_key', b.import_key,
        'bill_categories', jsonb_build_object('key', c.key, 'name', c.name),
        'bill_shares', coalesce((
          select jsonb_agg(jsonb_build_object('member_id', s.member_id, 'amount_poisha', s.amount_poisha))
          from public.bill_shares s where s.bill_id = b.id), '[]'::jsonb))
        order by b.created_at)
      from public.bills b join public.bill_categories c on c.id = b.category_id
      where b.month_id = mo.id), '[]'::jsonb),
    'deposits', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', d.id, 'member_id', d.member_id, 'date', d.date, 'amount_poisha', d.amount_poisha,
        'type', d.type, 'method', d.method, 'trx_id', d.trx_id, 'note', d.note, 'status', d.status,
        'created_by', d.created_by, 'import_key', d.import_key) order by d.date desc, d.created_at desc)
      from public.deposits d where d.month_id = mo.id), '[]'::jsonb),
    'opening', coalesce((
      select jsonb_agg(jsonb_build_object('member_id', o.member_id, 'amount_poisha', o.amount_poisha))
      from public.opening_balances o where o.month_id = mo.id), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'bill_id', p.bill_id, 'member_id', p.member_id, 'amount_poisha', p.amount_poisha,
        'paid_on', p.paid_on, 'status', p.status, 'created_by', p.created_by) order by p.paid_on, p.created_at)
      from public.bill_payments p where p.month_id = mo.id), '[]'::jsonb)
  )
  from public.months mo where mo.id = p_month_id
$$;
