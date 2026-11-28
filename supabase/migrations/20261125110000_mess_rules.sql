-- Round 2, phase 2: the mess's own rules (2026-11-25).

-- ---------------------------------------------------------------- 1. bills collected separately
-- 'separate': each person pays their bill share to the bill's collector (bills.paid_by_member_id); bills
-- don't touch meal balances or the meal cash. 'pool': bills are paid from meal deposits (the old behaviour).
alter table public.messes add column bills_mode text not null default 'separate'
  check (bills_mode in ('pool', 'separate'));
grant update (bills_mode) on public.messes to authenticated;

create table public.bill_payments (
  id uuid primary key default gen_random_uuid(),
  mess_id uuid not null,
  month_id uuid not null,
  bill_id uuid not null references public.bills (id) on delete cascade,
  member_id uuid not null,
  amount_poisha bigint not null check (amount_poisha between 1 and 1000000000),
  paid_on date not null default public.dhaka_today(),
  status public.entry_status not null default 'pending',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (month_id, mess_id) references public.months (id, mess_id) on delete cascade,
  foreign key (member_id, mess_id) references public.mess_members (id, mess_id) on delete cascade
);
create index on public.bill_payments (month_id);
create index on public.bill_payments (bill_id);

alter table public.bill_payments enable row level security;
revoke all on public.bill_payments from anon;
revoke insert, update, delete on public.bill_payments from authenticated;
create policy "members read bill payments" on public.bill_payments for select to authenticated
  using (private.can_read_mess(mess_id));

create trigger z_audit after insert or update or delete on public.bill_payments
  for each row execute function private.audit();
create trigger y_sheet_dirty after insert or update or delete on public.bill_payments
  for each row execute function private.mark_sheet_dirty();

-- Payments are written only through these functions. A manager or the bill's collector records a payment as
-- received; a member can say "I paid" for their own share, which waits for the manager or collector.
-- Payments are allowed in closed months too: they never change the meal money.
create function public.record_bill_payment(p_bill_id uuid, p_member_id uuid, p_amount bigint, p_paid_on date)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_bill public.bills;
  v_me uuid;
  v_trusted boolean;
  v_id uuid;
begin
  select * into v_bill from public.bills where id = p_bill_id;
  if v_bill.id is null then
    raise exception 'not_allowed';
  end if;
  v_me := private.my_member_id(v_bill.mess_id);
  if v_me is null then
    raise exception 'not_member';
  end if;
  if p_amount is null or p_amount <= 0 or p_paid_on is null
     or not exists (select 1 from public.mess_members where id = p_member_id and mess_id = v_bill.mess_id) then
    raise exception 'invalid';
  end if;
  -- coalesce: a bill without a collector must not make this check NULL (NULL would let anything through).
  v_trusted := coalesce(private.is_mess_manager(v_bill.mess_id) or v_bill.paid_by_member_id = v_me, false);
  if not v_trusted and p_member_id <> v_me then
    raise exception 'not_allowed';
  end if;
  perform set_config('mess.actor', (select auth.uid())::text, true);
  insert into public.bill_payments (mess_id, month_id, bill_id, member_id, amount_poisha, paid_on, status, created_by)
  values (v_bill.mess_id, v_bill.month_id, v_bill.id, p_member_id, p_amount, p_paid_on,
          case when v_trusted then 'approved'::public.entry_status else 'pending' end, (select auth.uid()))
  returning id into v_id;
  return v_id;
end
$$;

create function public.decide_bill_payment(p_id uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_pay public.bill_payments;
  v_collector uuid;
begin
  select * into v_pay from public.bill_payments where id = p_id for update;
  if v_pay.id is null then
    raise exception 'not_allowed';
  end if;
  select paid_by_member_id into v_collector from public.bills where id = v_pay.bill_id;
  if not coalesce(private.is_mess_manager(v_pay.mess_id) or v_collector = private.my_member_id(v_pay.mess_id), false) then
    raise exception 'not_manager';
  end if;
  if v_pay.status <> 'pending' then
    raise exception 'already_decided';
  end if;
  perform set_config('mess.actor', (select auth.uid())::text, true);
  update public.bill_payments
  set status = case when p_approve then 'approved'::public.entry_status else 'rejected' end
  where id = p_id;
end
$$;

create function public.delete_bill_payment(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_pay public.bill_payments;
  v_collector uuid;
  v_me uuid;
begin
  select * into v_pay from public.bill_payments where id = p_id for update;
  if v_pay.id is null then
    raise exception 'not_allowed';
  end if;
  v_me := private.my_member_id(v_pay.mess_id);
  select paid_by_member_id into v_collector from public.bills where id = v_pay.bill_id;
  if not coalesce(private.is_mess_manager(v_pay.mess_id) or v_collector = v_me
                  or (v_pay.member_id = v_me and v_pay.status = 'pending'), false) then
    raise exception 'not_allowed';
  end if;
  perform set_config('mess.actor', (select auth.uid())::text, true);
  delete from public.bill_payments where id = p_id;
end
$$;

revoke all on function public.record_bill_payment(uuid, uuid, bigint, date) from anon, authenticated, public;
revoke all on function public.decide_bill_payment(uuid, boolean) from anon, authenticated, public;
revoke all on function public.delete_bill_payment(uuid) from anon, authenticated, public;
grant execute on function public.record_bill_payment(uuid, uuid, bigint, date) to authenticated;
grant execute on function public.decide_bill_payment(uuid, boolean) to authenticated;
grant execute on function public.delete_bill_payment(uuid) to authenticated;

-- Recurring bills keep their collector when copied into the new month.
create or replace function private.ensure_months(p_mess_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_current date := date_trunc('month', public.dhaka_today())::date;
  v_month public.months;
  v_prev uuid;
  v_bill public.bills;
  v_new uuid;
  v_prev_system text := current_setting('mess.system', true);
begin
  perform private.ensure_month(p_mess_id, v_current);
  perform private.ensure_month(p_mess_id, (v_current + interval '1 month')::date);

  select * into v_month from public.months
  where mess_id = p_mess_id and year = extract(year from v_current) and month = extract(month from v_current)
  for update;

  if v_month.status = 'open' and not v_month.recurring_copied then
    select id into v_prev from public.months
    where mess_id = p_mess_id and make_date(year, month, 1) < v_current
    order by year desc, month desc limit 1;

    perform set_config('mess.system', 'on', true);
    if v_prev is not null then
      for v_bill in select * from public.bills where month_id = v_prev and recurring loop
        insert into public.bills (mess_id, month_id, category_id, amount_poisha, note, recurring, created_by, split,
                                  paid_by_member_id)
        values (v_bill.mess_id, v_month.id, v_bill.category_id, v_bill.amount_poisha, v_bill.note, true,
                v_bill.created_by, v_bill.split,
                (select id from public.mess_members
                 where id = v_bill.paid_by_member_id and (left_on is null or left_on >= v_current)))
        returning id into v_new;
        insert into public.bill_shares (bill_id, mess_id, month_id, member_id, amount_poisha)
        select v_new, mess_id, v_month.id, member_id, amount_poisha
        from public.bill_shares where bill_id = v_bill.id;
      end loop;
    end if;
    update public.months set recurring_copied = true where id = v_month.id;
    perform set_config('mess.system', coalesce(v_prev_system, 'off'), true);
  end if;
end
$$;

-- ---------------------------------------------------------------- 2. closing: by a manager or automatically
-- p_actor null = the automatic close at the end of the month (this function is service-role only).
-- In 'separate' mode bills are not part of the meal cash, so the cross-check leaves them out.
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
                where month_id = mo.id and status = 'approved' and paid_by_member_id is null), 0)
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

-- Saved monthly reports (Excel files), private, written by the server only. Members of the mess can read them.
insert into storage.buckets (id, name, public) values ('reports', 'reports', false)
on conflict (id) do nothing;
create policy "members read their mess reports" on storage.objects for select to authenticated
  using (bucket_id = 'reports' and private.can_read_mess(private.try_uuid((storage.foldername(name))[1])));

-- ---------------------------------------------------------------- 3. a person without an account claims their row
-- An email invite can point at an existing member (no account yet). Signing in with that email links the
-- account to that member, so their history and balance stay with them.
alter table public.mess_invites add column member_id uuid;
alter table public.mess_invites
  add constraint mess_invites_member_fk foreign key (member_id, mess_id)
  references public.mess_members (id, mess_id) on delete cascade;
create unique index mess_invites_one_per_member on public.mess_invites (member_id) where member_id is not null;
grant insert (member_id) on public.mess_invites to authenticated;

create or replace function private.invite_defaults() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
begin
  new.created_by := private.current_actor();
  new.email := lower(trim(new.email));
  if new.member_id is not null then
    select display_name into v_name from public.mess_members
    where id = new.member_id and mess_id = new.mess_id and user_id is null and left_on is null;
    if v_name is null then
      raise exception 'invalid';
    end if;
    new.display_name := v_name;
  end if;
  return new;
end
$$;
revoke all on function private.invite_defaults() from anon, authenticated, public;

-- Links an account to a member row that had none, and records it in the activity log.
create function private.link_account(p_member_id uuid, p_user_id uuid, p_actor uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_old public.mess_members;
  v_new public.mess_members;
  v_prev_system text := current_setting('mess.system', true);
begin
  select * into v_old from public.mess_members where id = p_member_id and user_id is null for update;
  if v_old.id is null then
    return false;
  end if;
  perform set_config('mess.system', 'on', true); -- user_id is otherwise immutable
  update public.mess_members set user_id = p_user_id where id = p_member_id returning * into v_new;
  perform set_config('mess.system', coalesce(v_prev_system, 'off'), true);
  insert into public.audit_log (mess_id, actor_id, table_name, row_id, action, old, new)
  values (v_new.mess_id, p_actor, 'mess_members', v_new.id, 'UPDATE', to_jsonb(v_old), to_jsonb(v_new));
  return true;
end
$$;
revoke all on function private.link_account(uuid, uuid, uuid) from anon, authenticated, public;

create or replace function public.accept_email_invite() returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_invite public.mess_invites;
begin
  if v_uid is null then
    return null;
  end if;
  if exists (select 1 from public.mess_members where user_id = v_uid and left_on is null) then
    return null;
  end if;
  select lower(email) into v_email from auth.users where id = v_uid;
  select i.* into v_invite from public.mess_invites i
  join public.messes m on m.id = i.mess_id
  where i.email = v_email and not m.disabled
  order by i.created_at
  limit 1
  for update of i;
  if v_invite.id is null then
    return null;
  end if;

  perform set_config('mess.actor', v_uid::text, true);
  if v_invite.member_id is null or not private.link_account(v_invite.member_id, v_uid, v_uid) then
    insert into public.mess_members (mess_id, user_id, display_name, role, joined_on)
    values (v_invite.mess_id, v_uid, v_invite.display_name, v_invite.role, public.dhaka_today());
  elsif v_invite.role = 'manager' then
    update public.mess_members set role = 'manager' where id = v_invite.member_id;
  end if;
  -- The join itself is logged; clearing the used invite isn't an event of its own.
  perform set_config('mess.system', 'on', true);
  delete from public.mess_invites where email = v_email;
  delete from public.join_requests where user_id = v_uid and status = 'pending';
  perform set_config('mess.system', 'off', true);
  return v_invite.mess_id;
end
$$;

-- Approving a join request can link the person to an existing member without an account.
drop function public.decide_join(uuid, boolean);
create function public.decide_join(p_request_id uuid, p_approve boolean, p_member_id uuid default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.join_requests;
begin
  select * into r from public.join_requests where id = p_request_id for update;
  if r.id is null or not private.is_mess_manager(r.mess_id) then
    raise exception 'not_manager';
  end if;
  if r.status <> 'pending' then
    raise exception 'already_decided';
  end if;
  if p_approve then
    if exists (select 1 from public.mess_members where user_id = r.user_id and left_on is null) then
      raise exception 'already_in_mess';
    end if;
    if p_member_id is not null then
      if not exists (select 1 from public.mess_members
                     where id = p_member_id and mess_id = r.mess_id and user_id is null and left_on is null) then
        raise exception 'invalid';
      end if;
      perform private.link_account(p_member_id, r.user_id, (select auth.uid()));
    else
      insert into public.mess_members (mess_id, user_id, display_name, joined_on)
      values (r.mess_id, r.user_id, r.display_name, public.dhaka_today());
    end if;
  end if;
  update public.join_requests
  set status = case when p_approve then 'approved'::public.request_status else 'rejected' end,
      decided_by = (select auth.uid()),
      decided_at = now()
  where id = r.id;
end
$$;
revoke all on function public.decide_join(uuid, boolean, uuid) from anon, authenticated, public;
grant execute on function public.decide_join(uuid, boolean, uuid) to authenticated;
