-- 2026-12-12: bazar paid from someone's own money is a mess-cash expense with a linked deposit (20261205110000).
-- The closing cross-check still left that bazar out of the cash, so a month with any own-money bazar refused to
-- close ("balance_mismatch"). Same function as before, with that one condition removed.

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
  delete from public.opening_balances where month_id = v_next;
  insert into public.opening_balances (month_id, mess_id, member_id, amount_poisha)
  select v_next, mo.mess_id, key::uuid, value::bigint
  from jsonb_each_text(p_balances) where value::bigint <> 0;
end
$$;
