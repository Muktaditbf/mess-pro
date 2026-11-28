-- Features from the user's November sheet.

-- ---------------------------------------------------------------- 35. member order
alter table public.mess_members add column sort_order int not null default 0;
update public.mess_members mm set sort_order = o.n
from (
  select id, row_number() over (partition by mess_id order by joined_on, created_at, id) as n
  from public.mess_members
) o
where o.id = mm.id;

create function private.member_defaults() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.sort_order = 0 then
    new.sort_order := coalesce((select max(sort_order) from public.mess_members where mess_id = new.mess_id), 0) + 1;
  end if;
  return new;
end
$$;
create trigger a_member_defaults before insert on public.mess_members
  for each row execute function private.member_defaults();
grant update (sort_order) on public.mess_members to authenticated;

create or replace function private.guard_member_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.is_system() then
    return new;
  end if;
  if (new.mess_id, new.user_id) is distinct from (old.mess_id, old.user_id) then
    raise exception 'member_immutable';
  end if;
  if not (private.is_mess_manager(old.mess_id) or (select auth.role()) = 'service_role')
     and (new.role, new.left_on, new.joined_on, new.sort_order)
         is distinct from (old.role, old.left_on, old.joined_on, old.sort_order) then
    raise exception 'not_manager';
  end if;
  if old.role = 'manager' and old.left_on is null
     and (new.role <> 'manager' or new.left_on is not null)
     and not exists (
       select 1 from public.mess_members
       where mess_id = old.mess_id and id <> old.id and role = 'manager' and left_on is null
     ) then
    raise exception 'last_manager';
  end if;
  return new;
end
$$;

-- ---------------------------------------------------------------- 36. half meals
alter table public.meals drop constraint meals_breakfast_check;
alter table public.meals drop constraint meals_dinner_check;
alter table public.meals
  alter column breakfast type numeric(2, 1) using breakfast::numeric,
  alter column dinner type numeric(2, 1) using dinner::numeric;
alter table public.meals add constraint meals_breakfast_check check (breakfast in (0, 0.5, 1));
alter table public.meals add constraint meals_dinner_check check (dinner in (0, 0.5, 1));

-- ---------------------------------------------------------------- 37. custom bill shares
alter table public.bills add column split text not null default 'days' check (split in ('days', 'custom'));

create table public.bill_shares (
  bill_id uuid not null references public.bills (id) on delete cascade,
  mess_id uuid not null,
  month_id uuid not null,
  member_id uuid not null,
  amount_poisha bigint not null check (amount_poisha between 0 and 1000000000),
  primary key (bill_id, member_id),
  foreign key (month_id, mess_id) references public.months (id, mess_id) on delete cascade,
  foreign key (member_id, mess_id) references public.mess_members (id, mess_id) on delete cascade
);
create index on public.bill_shares (month_id);

create trigger c_guard_closed before insert or update or delete on public.bill_shares
  for each row execute function private.guard_closed_month();
create trigger y_sheet_dirty after insert or update or delete on public.bill_shares
  for each row execute function private.mark_sheet_dirty();
create trigger z_audit after insert or update or delete on public.bill_shares
  for each row execute function private.audit();

alter table public.bill_shares enable row level security;
revoke all on public.bill_shares from anon;
revoke insert, update, delete on public.bill_shares from authenticated;
create policy "members read bill shares" on public.bill_shares for select to authenticated
  using (private.can_read_mess(mess_id));

-- Bills are saved only through save_bill, so a custom bill's shares always add up to its amount.
revoke insert, update on public.bills from authenticated;

create function public.save_bill(
  p_id uuid,
  p_month_id uuid,
  p_category_id uuid,
  p_amount bigint,
  p_note text,
  p_paid_by uuid,
  p_recurring boolean,
  p_shares jsonb -- null = split by days stayed; {"<member id>": poisha, ...} = custom amounts
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_mess uuid := (select mess_id from public.months where id = p_month_id);
  v_id uuid := p_id;
  v_sum bigint;
begin
  if v_mess is null or not private.is_mess_manager(v_mess) then
    raise exception 'not_manager';
  end if;
  if p_shares is not null then
    if exists (select 1 from jsonb_each_text(p_shares) where value::bigint < 0) then
      raise exception 'invalid';
    end if;
    select coalesce(sum(value::bigint), 0) into v_sum from jsonb_each_text(p_shares);
    if v_sum <> p_amount then
      raise exception 'shares_mismatch';
    end if;
  end if;

  if v_id is null then
    insert into public.bills (mess_id, month_id, category_id, amount_poisha, note, paid_by_member_id, recurring, split)
    values (v_mess, p_month_id, p_category_id, p_amount, nullif(trim(p_note), ''), p_paid_by, p_recurring,
            case when p_shares is null then 'days' else 'custom' end)
    returning id into v_id;
  else
    update public.bills
    set category_id = p_category_id, amount_poisha = p_amount, note = nullif(trim(p_note), ''),
        paid_by_member_id = p_paid_by, recurring = p_recurring,
        split = case when p_shares is null then 'days' else 'custom' end
    where id = v_id and mess_id = v_mess;
    if not found then
      raise exception 'not_allowed';
    end if;
  end if;

  delete from public.bill_shares where bill_id = v_id;
  if p_shares is not null then
    insert into public.bill_shares (bill_id, mess_id, month_id, member_id, amount_poisha)
    select v_id, v_mess, (select month_id from public.bills where id = v_id), key::uuid, value::bigint
    from jsonb_each_text(p_shares)
    where value::bigint > 0;
  end if;
  return v_id;
end
$$;
revoke all on function public.save_bill(uuid, uuid, uuid, bigint, text, uuid, boolean, jsonb) from anon, authenticated, public;
grant execute on function public.save_bill(uuid, uuid, uuid, bigint, text, uuid, boolean, jsonb) to authenticated;

-- Recurring bills are copied with their custom shares.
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
        insert into public.bills (mess_id, month_id, category_id, amount_poisha, note, recurring, created_by, split)
        values (v_bill.mess_id, v_month.id, v_bill.category_id, v_bill.amount_poisha, v_bill.note, true,
                v_bill.created_by, v_bill.split)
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

-- ---------------------------------------------------------------- 38. who did the bazar
alter table public.bazar_entries add column shopper_ids uuid[] not null default '{}';

create function private.check_shoppers() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from unnest(new.shopper_ids) s(id)
    where not exists (select 1 from public.mess_members where id = s.id and mess_id = new.mess_id)
  ) then
    raise exception 'invalid';
  end if;
  return new;
end
$$;
create trigger b_shoppers before insert or update of shopper_ids on public.bazar_entries
  for each row execute function private.check_shoppers();

-- ---------------------------------------------------------------- 39. useful numbers
create table public.mess_contacts (
  id uuid primary key default gen_random_uuid(),
  mess_id uuid not null references public.messes (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 60),
  phone text not null check (phone ~ '^\+?[0-9][0-9 -]{4,19}$'),
  is_cook boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index mess_contacts_one_cook on public.mess_contacts (mess_id) where is_cook;
create trigger z_audit after insert or update or delete on public.mess_contacts
  for each row execute function private.audit();

alter table public.mess_contacts enable row level security;
revoke all on public.mess_contacts from anon;
create policy "members read contacts" on public.mess_contacts for select to authenticated
  using (private.can_read_mess(mess_id));
create policy "managers write contacts" on public.mess_contacts for all to authenticated
  using (private.is_mess_manager(mess_id)) with check (private.is_mess_manager(mess_id));

-- ---------------------------------------------------------------- 40. new month on the 1st
-- Run daily by pg_cron (see docs/SELF-HOSTING.md). Creates the current and next month for every mess (meal rows,
-- recurring bills) and marks this month's Google Sheet tab for creation. Safe to run any number of times.
create function public.start_new_months() returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_mess public.messes;
  v_current date := date_trunc('month', public.dhaka_today())::date;
  v_month uuid;
  v_count int := 0;
begin
  for v_mess in select * from public.messes where not disabled loop
    perform private.ensure_months(v_mess.id);
    v_count := v_count + 1;
    if v_mess.sheet_id is not null then
      select id into v_month from public.months
      where mess_id = v_mess.id and year = extract(year from v_current) and month = extract(month from v_current);
      insert into public.sheet_sync_state (month_id, mess_id, dirty_since)
      values (v_month, v_mess.id, now())
      on conflict (month_id) do nothing;
    end if;
  end loop;
  return v_count;
end
$$;
revoke all on function public.start_new_months() from anon, authenticated, public;
grant execute on function public.start_new_months() to service_role;
