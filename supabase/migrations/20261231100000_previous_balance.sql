-- 2026-12-31: a starting balance from before Mess Pro (or before someone was added): an old due, or extra money.
-- It is kept apart in by_hand_poisha, because closing a month rewrites what comes over from it. amount_poisha stays
-- the whole starting balance, so every calculation reads it exactly as before.

alter table public.opening_balances add column by_hand_poisha bigint not null default 0
  check (by_hand_poisha between -1000000000 and 1000000000);

-- p_amount: minus = they owe, plus = extra money, 0 = remove it.
create function public.set_previous_balance(p_month_id uuid, p_member_id uuid, p_amount bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  mo public.months;
  v_old bigint;
begin
  select * into mo from public.months where id = p_month_id for update;
  if mo.id is null or not private.is_mess_manager(mo.mess_id) then
    raise exception 'not_manager';
  end if;
  if mo.status <> 'open' then
    raise exception 'month_closed';
  end if;
  if p_amount is null or p_amount not between -1000000000 and 1000000000
     or not exists (select 1 from public.mess_members where id = p_member_id and mess_id = mo.mess_id) then
    raise exception 'invalid';
  end if;

  select by_hand_poisha into v_old from public.opening_balances
  where month_id = mo.id and member_id = p_member_id;
  v_old := coalesce(v_old, 0);
  if v_old = p_amount then
    return;
  end if;

  insert into public.opening_balances as o (month_id, mess_id, member_id, amount_poisha, by_hand_poisha)
  values (mo.id, mo.mess_id, p_member_id, p_amount, p_amount)
  on conflict (month_id, member_id) do update
    set amount_poisha = o.amount_poisha - o.by_hand_poisha + excluded.by_hand_poisha,
        by_hand_poisha = excluded.by_hand_poisha;

  -- The activity page hides opening_balances (closing a month writes one row per person), so this gets its own line.
  insert into public.audit_log (mess_id, actor_id, table_name, row_id, action, old, new)
  values (mo.mess_id, (select auth.uid()), 'previous_balance', p_member_id, 'UPDATE',
          jsonb_build_object('member_id', p_member_id, 'amount_poisha', v_old),
          jsonb_build_object('member_id', p_member_id, 'amount_poisha', p_amount));
end
$$;
revoke all on function public.set_previous_balance(uuid, uuid, bigint) from anon, public;
grant execute on function public.set_previous_balance(uuid, uuid, bigint) to authenticated;

-- Same as 20261212100000, except the end: what was entered by hand for the next month stays.
create or replace function public.close_month(p_month_id uuid, p_actor uuid, p_balances jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  mo public.months;
  v_mode text;
  v_next uuid;
  v_first_next date;
  v_sum bigint;
  v_cash bigint;
begin
  select * into mo from public.months where id = p_month_id for update;
  if mo.id is null then
    raise exception 'not_found';
  end if;
  if p_actor is not null and not exists (
    select 1 from public.mess_members
    where mess_id = mo.mess_id and user_id = p_actor and role = 'manager' and left_on is null
  ) then
    raise exception 'not_manager';
  end if;
  if mo.status <> 'open' then
    raise exception 'month_closed';
  end if;
  v_first_next := (make_date(mo.year, mo.month, 1) + interval '1 month')::date;
  if public.dhaka_today() < v_first_next then
    raise exception 'month_not_ended';
  end if;
  if exists (select 1 from public.bazar_entries where month_id = mo.id and status = 'pending')
     or exists (select 1 from public.deposits where month_id = mo.id and status = 'pending') then
    raise exception 'pending_entries';
  end if;
  if exists (select 1 from public.bazar_entries where month_id = mo.id and status = 'approved')
     and not exists (
       select 1 from public.meals
       where month_id = mo.id and breakfast + dinner + guest_breakfast + guest_dinner > 0
     ) then
    raise exception 'no_meals';
  end if;
  if exists (
    select 1 from jsonb_each_text(p_balances) b
    where not exists (select 1 from public.mess_members where id = b.key::uuid and mess_id = mo.mess_id)
  ) then
    raise exception 'unknown_member';
  end if;

  select bills_mode into v_mode from public.messes where id = mo.mess_id;
  -- Cross-check the app's ledger: the sum of balances must equal the cash in hand.
  select coalesce(sum(value::bigint), 0) into v_sum from jsonb_each_text(p_balances);
  select
      coalesce((select sum(amount_poisha) from public.opening_balances where month_id = mo.id), 0)
    + coalesce((select sum(amount_poisha) from public.deposits
                where month_id = mo.id and status = 'approved' and type = 'deposit'), 0)
    - coalesce((select sum(amount_poisha) from public.deposits
                where month_id = mo.id and status = 'approved' and type = 'refund'), 0)
    - coalesce((select sum(amount_poisha) from public.bazar_entries
                where month_id = mo.id and status = 'approved'), 0)
    - case when v_mode = 'pool' then
        coalesce((select sum(amount_poisha) from public.bills
                  where month_id = mo.id and paid_by_member_id is null), 0)
      else 0 end
    into v_cash;
  if v_sum <> v_cash then
    raise exception 'balance_mismatch';
  end if;

  if p_actor is not null then
    perform set_config('mess.actor', p_actor::text, true);
  end if;
  update public.months set status = 'closed', closed_at = now(), closed_by = p_actor where id = mo.id;

  v_next := private.ensure_month(mo.mess_id, v_first_next);
  if (select status from public.months where id = v_next) = 'closed' then
    raise exception 'later_month_closed';
  end if;
  delete from public.opening_balances where month_id = v_next and by_hand_poisha = 0;
  update public.opening_balances set amount_poisha = by_hand_poisha where month_id = v_next;
  insert into public.opening_balances as o (month_id, mess_id, member_id, amount_poisha)
  select v_next, mo.mess_id, key::uuid, value::bigint
  from jsonb_each_text(p_balances) where value::bigint <> 0
  on conflict (month_id, member_id) do update set amount_poisha = excluded.amount_poisha + o.by_hand_poisha;
end
$$;
