-- 2026-12-05: bazar paid from someone's own money now becomes a real deposit for them, automatically.
-- The bazar stays a mess-cash expense; a linked deposit (same date and amount) credits the shopper, so Deposits,
-- statements, balances and a connected Google Sheet all show it. Balances and cash in hand do not change:
-- deposit +N and bazar from cash +N cancel out. (The ledger no longer credits "paid from own money" itself:
-- src/lib/month-report passes such bazar to it as mess cash.)

alter table public.deposits add column bazar_entry_id uuid unique references public.bazar_entries (id) on delete cascade;

-- Keeps the linked deposit in step with its bazar: created, changed, approved/rejected, or removed with it.
create function private.sync_own_money_deposit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_prev text := current_setting('mess.system', true);
  v_dep public.deposits;
begin
  perform set_config('mess.system', 'on', true);
  if new.paid_by_member_id is null then
    delete from public.deposits where bazar_entry_id = new.id;
  else
    select * into v_dep from public.deposits where bazar_entry_id = new.id;
    if v_dep.id is null then
      insert into public.deposits (mess_id, member_id, date, amount_poisha, type, method, note, bazar_entry_id)
      values (new.mess_id, new.paid_by_member_id, new.date, new.amount_poisha, 'deposit', 'cash',
              'Bazar paid from own money', new.id);
      select * into v_dep from public.deposits where bazar_entry_id = new.id;
    else
      update public.deposits
      set member_id = new.paid_by_member_id, date = new.date, amount_poisha = new.amount_poisha
      where id = v_dep.id;
    end if;
    if v_dep.status is distinct from new.status then
      update public.deposits set status = new.status where id = v_dep.id;
    end if;
  end if;
  perform set_config('mess.system', coalesce(v_prev, 'off'), true);
  return null;
end
$$;
revoke all on function private.sync_own_money_deposit() from anon, authenticated, public;
create trigger y_own_money after insert or update on public.bazar_entries
  for each row execute function private.sync_own_money_deposit();

-- A bazar that is deleted takes its linked deposit with it.
create function private.drop_own_money_deposit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_prev text := current_setting('mess.system', true);
begin
  perform set_config('mess.system', 'on', true);
  delete from public.deposits where bazar_entry_id = old.id;
  perform set_config('mess.system', coalesce(v_prev, 'off'), true);
  return old;
end
$$;
revoke all on function private.drop_own_money_deposit() from anon, authenticated, public;
create trigger a_own_money_drop before delete on public.bazar_entries
  for each row execute function private.drop_own_money_deposit();

-- A linked deposit is changed only through its bazar.
create function private.guard_linked_deposit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.bazar_entry_id is not null and not private.is_system() then
    raise exception 'linked_to_bazar';
  end if;
  return coalesce(new, old);
end
$$;
revoke all on function private.guard_linked_deposit() from anon, authenticated, public;
create trigger a_linked_guard before update or delete on public.deposits
  for each row execute function private.guard_linked_deposit();

-- The month's data carries the link, so pages can label these deposits and leave them out of "to approve".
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
        'created_by', d.created_by, 'import_key', d.import_key,
        'bazar_entry_id', d.bazar_entry_id) order by d.date desc, d.created_at desc)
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

-- Existing own-money bazar (also in closed months, which only the system may touch) gets its deposit now.
do $$
declare
  v_prev text := current_setting('mess.system', true);
  b public.bazar_entries;
  v_dep uuid;
begin
  perform set_config('mess.system', 'on', true);
  for b in select * from public.bazar_entries where paid_by_member_id is not null loop
    insert into public.deposits (mess_id, member_id, date, amount_poisha, type, method, note, bazar_entry_id)
    values (b.mess_id, b.paid_by_member_id, b.date, b.amount_poisha, 'deposit', 'cash',
            'Bazar paid from own money', b.id)
    returning id into v_dep;
    if b.status <> 'approved' then
      update public.deposits set status = b.status where id = v_dep;
    end if;
  end loop;
  perform set_config('mess.system', coalesce(v_prev, 'off'), true);
end
$$;
