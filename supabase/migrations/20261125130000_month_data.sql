-- Round 2, phase 6 (speed): a month's data in one call instead of eight queries, and the page's month picked in
-- the same call (no separate round trips for the month list and the cutoffs). Reads only; the caller must be able
-- to read the mess (the same rule as the tables' RLS), or be the server.

create function private.month_json(p_month_id uuid) returns jsonb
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
        'guest_breakfast', x.guest_breakfast, 'guest_dinner', x.guest_dinner) order by x.date, x.member_id)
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
revoke all on function private.month_json(uuid) from anon, authenticated, public;

create function private.mess_json(p_mess_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'breakfast_cutoff', m.breakfast_cutoff, 'dinner_cutoff', m.dinner_cutoff, 'bills_mode', m.bills_mode)
  from public.messes m where m.id = p_mess_id
$$;
revoke all on function private.mess_json(uuid) from anon, authenticated, public;

-- One month by id (statements, closing, the Google Sheet, imports).
create function public.get_month(p_month_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  mo public.months;
begin
  select * into mo from public.months where id = p_month_id;
  if mo.id is null
     or not ((select auth.role()) = 'service_role' or private.can_read_mess(mo.mess_id)) then
    raise exception 'not_member';
  end if;
  return jsonb_build_object(
    'month', jsonb_build_object('id', mo.id, 'year', mo.year, 'month', mo.month, 'status', mo.status),
    'mess', private.mess_json(mo.mess_id),
    'data', private.month_json(mo.id));
end
$$;

-- What a page needs: every month (newest first), the mess's settings, and the asked-for month ("YYYY-MM";
-- null = this month in Dhaka) with its data. The month picked is that one, else the newest before it, else the
-- newest of all — the same rule as pickMonth() in src/lib/data.ts.
create function public.get_month_data(p_mess_id uuid, p_month text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_wanted date;
  mo public.months;
begin
  if not private.can_read_mess(p_mess_id) then
    raise exception 'not_member';
  end if;
  v_wanted := case when p_month ~ '^\d{4}-(0[1-9]|1[0-2])$'
                   then to_date(p_month || '-01', 'YYYY-MM-DD')
                   else date_trunc('month', public.dhaka_today())::date end;
  select * into mo from public.months
  where mess_id = p_mess_id and make_date(year, month, 1) <= v_wanted
  order by year desc, month desc limit 1;
  if mo.id is null then
    select * into mo from public.months where mess_id = p_mess_id order by year desc, month desc limit 1;
  end if;
  return jsonb_build_object(
    'months', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'year', m.year, 'month', m.month, 'status', m.status)
                       order by m.year desc, m.month desc)
      from public.months m where m.mess_id = p_mess_id), '[]'::jsonb),
    'mess', private.mess_json(p_mess_id),
    'month', case when mo.id is null then null
                  else jsonb_build_object('id', mo.id, 'year', mo.year, 'month', mo.month, 'status', mo.status) end,
    'data', case when mo.id is null then null else private.month_json(mo.id) end);
end
$$;

revoke all on function public.get_month(uuid) from anon, authenticated, public;
revoke all on function public.get_month_data(uuid, text) from anon, authenticated, public;
grant execute on function public.get_month(uuid) to authenticated, service_role;
grant execute on function public.get_month_data(uuid, text) to authenticated;
