-- Mess Pro core schema. Design: docs/ARCHITECTURE.md.
-- Money is integer poisha. Dates and cutoffs are Asia/Dhaka.
-- Errors are raised with a stable key as the message (e.g. 'meal_locked'); the app translates them.
-- New tables in later migrations must also: enable RLS, revoke from anon, and add audit triggers where relevant.

create schema if not exists private;
grant usage on schema private to authenticated, service_role;

-- ---------------------------------------------------------------- types
create type public.mess_role as enum ('manager', 'member');
create type public.entry_status as enum ('pending', 'approved', 'rejected');
create type public.deposit_type as enum ('deposit', 'refund');
create type public.payment_method as enum ('cash', 'bkash', 'nagad', 'other');
create type public.month_status as enum ('open', 'closed');
create type public.request_status as enum ('pending', 'approved', 'rejected');

create function public.dhaka_today() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Dhaka')::date
$$;

-- ---------------------------------------------------------------- tables
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  locale text not null default 'bn' check (locale in ('bn', 'en')),
  created_at timestamptz not null default now()
);

create table public.messes (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80),
  address text check (char_length(address) <= 200),
  invite_code text not null unique check (invite_code ~ '^[A-Z2-9]{6}$'),
  breakfast_cutoff time not null default '22:00', -- on the day before
  dinner_cutoff time not null default '15:00', -- on the same day
  sheet_id text,
  sheet_status text not null default 'disconnected'
    check (sheet_status in ('disconnected', 'connected', 'error')),
  sheet_error text,
  sheet_synced_at timestamptz,
  disabled boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.mess_members (
  id uuid primary key default gen_random_uuid(),
  mess_id uuid not null references public.messes (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null, -- null = offline member
  display_name text not null check (char_length(trim(display_name)) between 1 and 60),
  role public.mess_role not null default 'member',
  joined_on date not null,
  left_on date,
  default_breakfast boolean not null default true,
  default_dinner boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, mess_id),
  check (left_on is null or left_on >= joined_on),
  check (user_id is not null or role = 'member')
);
-- A user belongs to one mess at a time.
create unique index mess_members_one_active_mess on public.mess_members (user_id)
  where user_id is not null and left_on is null;
create index on public.mess_members (mess_id);

create table public.join_requests (
  id uuid primary key default gen_random_uuid(),
  mess_id uuid not null references public.messes (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 1 and 60),
  status public.request_status not null default 'pending',
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index join_requests_one_pending on public.join_requests (user_id)
  where status = 'pending';
create index on public.join_requests (mess_id, status);

create table public.months (
  id uuid primary key default gen_random_uuid(),
  mess_id uuid not null references public.messes (id) on delete cascade,
  year int not null check (year between 2020 and 2100),
  month int not null check (month between 1 and 12),
  status public.month_status not null default 'open',
  recurring_copied boolean not null default false,
  closed_at timestamptz,
  closed_by uuid references public.profiles (id) on delete set null,
  reopen_reason text check (char_length(reopen_reason) <= 300),
  created_at timestamptz not null default now(),
  unique (mess_id, year, month),
  unique (id, mess_id)
);

create table public.opening_balances (
  month_id uuid not null,
  mess_id uuid not null,
  member_id uuid not null,
  amount_poisha bigint not null,
  primary key (month_id, member_id),
  foreign key (month_id, mess_id) references public.months (id, mess_id) on delete cascade,
  foreign key (member_id, mess_id) references public.mess_members (id, mess_id) on delete cascade
);

create table public.meals (
  id uuid primary key default gen_random_uuid(),
  mess_id uuid not null,
  month_id uuid not null,
  member_id uuid not null,
  date date not null,
  breakfast smallint not null default 1 check (breakfast in (0, 1)),
  dinner smallint not null default 1 check (dinner in (0, 1)),
  guest_breakfast smallint not null default 0 check (guest_breakfast between 0 and 20),
  guest_dinner smallint not null default 0 check (guest_dinner between 0 and 20),
  updated_at timestamptz not null default now(),
  unique (member_id, date),
  foreign key (month_id, mess_id) references public.months (id, mess_id) on delete cascade,
  foreign key (member_id, mess_id) references public.mess_members (id, mess_id) on delete cascade
);
create index on public.meals (month_id);

create table public.bazar_entries (
  id uuid primary key default gen_random_uuid(),
  mess_id uuid not null,
  -- Always set from the date by trigger a_derive_month; the default only lets callers leave it out.
  month_id uuid not null default '00000000-0000-0000-0000-000000000000',
  date date not null,
  amount_poisha bigint not null check (amount_poisha between 1 and 1000000000),
  note text check (char_length(note) <= 300),
  receipt_path text check (char_length(receipt_path) <= 300),
  paid_by_member_id uuid, -- null = mess cash
  status public.entry_status not null default 'pending',
  created_by uuid references public.profiles (id) on delete set null,
  approved_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (month_id, mess_id) references public.months (id, mess_id) on delete cascade,
  foreign key (paid_by_member_id, mess_id) references public.mess_members (id, mess_id)
);
create index on public.bazar_entries (month_id);

create table public.bazar_duty (
  id uuid primary key default gen_random_uuid(),
  mess_id uuid not null references public.messes (id) on delete cascade,
  date date not null,
  member_id uuid not null,
  unique (mess_id, date),
  foreign key (member_id, mess_id) references public.mess_members (id, mess_id) on delete cascade
);

create table public.bill_categories (
  id uuid primary key default gen_random_uuid(),
  mess_id uuid not null references public.messes (id) on delete cascade,
  key text check (key in ('rent', 'gas', 'electricity', 'internet', 'cook', 'other')),
  name text check (char_length(trim(name)) between 1 and 40),
  check ((key is null) <> (name is null)), -- built-in (translated) or custom name
  unique (id, mess_id)
);
create unique index bill_categories_unique on public.bill_categories (mess_id, coalesce(key, lower(name)));

create table public.bills (
  id uuid primary key default gen_random_uuid(),
  mess_id uuid not null,
  month_id uuid not null,
  category_id uuid not null,
  amount_poisha bigint not null check (amount_poisha between 1 and 1000000000),
  note text check (char_length(note) <= 300),
  paid_by_member_id uuid, -- null = mess cash
  recurring boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (month_id, mess_id) references public.months (id, mess_id) on delete cascade,
  foreign key (category_id, mess_id) references public.bill_categories (id, mess_id),
  foreign key (paid_by_member_id, mess_id) references public.mess_members (id, mess_id)
);
create index on public.bills (month_id);

create table public.deposits (
  id uuid primary key default gen_random_uuid(),
  mess_id uuid not null,
  -- Always set from the date by trigger a_derive_month; the default only lets callers leave it out.
  month_id uuid not null default '00000000-0000-0000-0000-000000000000',
  member_id uuid not null,
  type public.deposit_type not null default 'deposit',
  amount_poisha bigint not null check (amount_poisha between 1 and 1000000000),
  method public.payment_method not null default 'cash',
  trx_id text check (char_length(trx_id) <= 40),
  date date not null,
  note text check (char_length(note) <= 300),
  status public.entry_status not null default 'pending',
  created_by uuid references public.profiles (id) on delete set null,
  approved_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (month_id, mess_id) references public.months (id, mess_id) on delete cascade,
  foreign key (member_id, mess_id) references public.mess_members (id, mess_id) on delete cascade
);
create index on public.deposits (month_id);

create table public.audit_log (
  id bigint generated always as identity primary key,
  mess_id uuid references public.messes (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  table_name text not null,
  row_id uuid,
  action text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  old jsonb,
  new jsonb,
  created_at timestamptz not null default now()
);
create index on public.audit_log (mess_id, created_at desc);

create table public.sheet_sync_state (
  month_id uuid primary key references public.months (id) on delete cascade,
  mess_id uuid not null references public.messes (id) on delete cascade,
  dirty_since timestamptz,
  last_synced_at timestamptz,
  last_error text,
  attempts int not null default 0
);

-- ---------------------------------------------------------------- helpers (private, used by RLS)
-- Read access lasts 60 days after leaving so people can see their final settlement.
create function private.can_read_mess(p_mess_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.mess_members mm
    join public.messes m on m.id = mm.mess_id
    where mm.mess_id = p_mess_id
      and mm.user_id = (select auth.uid())
      and not m.disabled
      and (mm.left_on is null or mm.left_on >= public.dhaka_today() - 60)
  )
$$;

create function private.my_member_id(p_mess_id uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select mm.id from public.mess_members mm
  join public.messes m on m.id = mm.mess_id
  where mm.mess_id = p_mess_id
    and mm.user_id = (select auth.uid())
    and not m.disabled
    and (mm.left_on is null or mm.left_on >= public.dhaka_today())
  limit 1
$$;

create function private.is_mess_manager(p_mess_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.mess_members mm
    join public.messes m on m.id = mm.mess_id
    where mm.mess_id = p_mess_id
      and mm.user_id = (select auth.uid())
      and mm.role = 'manager'
      and not m.disabled
      and (mm.left_on is null or mm.left_on >= public.dhaka_today())
  )
$$;

-- System mode: trusted internal code bypasses guards and audit (e.g. generating meal rows).
create function private.is_system() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(current_setting('mess.system', true), '') = 'on'
$$;

create function private.current_actor() returns uuid
language sql stable set search_path = '' as $$
  select coalesce((select auth.uid()), nullif(current_setting('mess.actor', true), '')::uuid)
$$;

create function private.new_invite_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  v_code text;
begin
  loop
    select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
      into v_code from generate_series(1, 6);
    exit when not exists (select 1 from public.messes where invite_code = v_code);
  end loop;
  return v_code;
end
$$;

-- One meal row per member per day of their stay, using their defaults.
create function private.generate_meals(p_month_id uuid, p_member_id uuid default null) returns void
language sql security definer set search_path = '' as $$
  insert into public.meals (mess_id, month_id, member_id, date, breakfast, dinner)
  select mo.mess_id, mo.id, mm.id, d::date, mm.default_breakfast::int, mm.default_dinner::int
  from public.months mo
  join public.mess_members mm on mm.mess_id = mo.mess_id
  cross join lateral generate_series(
    greatest(make_date(mo.year, mo.month, 1), mm.joined_on)::timestamp,
    least((make_date(mo.year, mo.month, 1) + interval '1 month - 1 day')::date,
          coalesce(mm.left_on, 'infinity'::date))::timestamp,
    interval '1 day') d
  where mo.id = p_month_id and (p_member_id is null or mm.id = p_member_id)
  on conflict (member_id, date) do nothing
$$;

-- Creates the month if missing (with meal rows) and returns its id.
create function private.ensure_month(p_mess_id uuid, p_first date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_prev_system text := current_setting('mess.system', true);
begin
  insert into public.months (mess_id, year, month)
  values (p_mess_id, extract(year from p_first), extract(month from p_first))
  on conflict (mess_id, year, month) do nothing
  returning id into v_id;

  if v_id is not null then
    perform set_config('mess.system', 'on', true);
    perform private.generate_meals(v_id);
    perform set_config('mess.system', coalesce(v_prev_system, 'off'), true);
  else
    select id into v_id from public.months
    where mess_id = p_mess_id and year = extract(year from p_first) and month = extract(month from p_first);
  end if;
  return v_id;
end
$$;

-- Current and next month exist; recurring bills are copied once a month becomes current.
create function private.ensure_months(p_mess_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_current date := date_trunc('month', public.dhaka_today())::date;
  v_month public.months;
  v_prev uuid;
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
      insert into public.bills (mess_id, month_id, category_id, amount_poisha, note, recurring, created_by)
      select mess_id, v_month.id, category_id, amount_poisha, note, true, created_by
      from public.bills where month_id = v_prev and recurring;
    end if;
    update public.months set recurring_copied = true where id = v_month.id;
    perform set_config('mess.system', coalesce(v_prev_system, 'off'), true);
  end if;
end
$$;

-- ---------------------------------------------------------------- trigger functions
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name)
  values (new.id, left(coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    nullif(split_part(new.email, '@', 1), ''),
    'Member'), 80));
  return new;
end
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

create function private.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  j jsonb := to_jsonb(coalesce(new, old));
begin
  if private.is_system() then
    return null;
  end if;
  insert into public.audit_log (mess_id, actor_id, table_name, row_id, action, old, new)
  values (
    case when tg_table_name = 'messes' then (j ->> 'id')::uuid else (j ->> 'mess_id')::uuid end,
    private.current_actor(),
    tg_table_name,
    (j ->> 'id')::uuid,
    tg_op,
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end
  );
  return null;
end
$$;

create function private.guard_closed_month() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.is_system() then
    return coalesce(new, old);
  end if;
  if tg_op in ('UPDATE', 'DELETE')
     and exists (select 1 from public.months where id = old.month_id and status = 'closed') then
    raise exception 'month_closed';
  end if;
  if tg_op in ('INSERT', 'UPDATE')
     and exists (select 1 from public.months where id = new.month_id and status = 'closed') then
    raise exception 'month_closed';
  end if;
  return coalesce(new, old);
end
$$;

-- Dated entries belong to the month of their date.
create function private.derive_month() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.month_id := (
    select id from public.months
    where mess_id = new.mess_id
      and year = extract(year from new.date)
      and month = extract(month from new.date)
  );
  if new.month_id is null then
    raise exception 'month_not_open';
  end if;
  return new;
end
$$;

-- Bazar and deposits: managers' entries are approved at once, members' entries wait for approval.
create function private.entry_status() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_manager boolean := private.is_system() or private.is_mess_manager(new.mess_id);
begin
  if tg_op = 'INSERT' then
    new.created_by := private.current_actor();
    if v_manager then
      new.status := 'approved';
      new.approved_by := new.created_by;
    else
      new.status := 'pending';
      new.approved_by := null;
    end if;
  else
    if new.mess_id <> old.mess_id then
      raise exception 'mess_immutable';
    end if;
    new.created_by := old.created_by;
    if new.status is distinct from old.status then
      if not v_manager then
        raise exception 'not_manager';
      end if;
      new.approved_by := case when new.status = 'approved' then private.current_actor() end;
    elsif not v_manager then
      new.approved_by := old.approved_by;
    end if;
    new.updated_at := now();
  end if;
  return new;
end
$$;

create function private.bill_defaults() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    -- Recurring copies (system mode) keep the original creator; everyone else is recorded as themselves.
    if not private.is_system() then
      new.created_by := private.current_actor();
    end if;
  else
    if new.mess_id <> old.mess_id then
      raise exception 'mess_immutable';
    end if;
    new.created_by := old.created_by;
    new.updated_at := now();
  end if;
  return new;
end
$$;

-- Members can change their own meals only before the cutoff; managers any time while the month is open.
create function private.guard_meal_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_mess public.messes;
begin
  if (new.mess_id, new.month_id, new.member_id, new.date)
     is distinct from (old.mess_id, old.month_id, old.member_id, old.date) then
    raise exception 'meal_row_immutable';
  end if;
  new.updated_at := now();
  if private.is_system() or private.is_mess_manager(new.mess_id) then
    return new;
  end if;
  select * into v_mess from public.messes where id = new.mess_id;
  if (new.breakfast, new.guest_breakfast) is distinct from (old.breakfast, old.guest_breakfast)
     and now() >= ((new.date - 1) + v_mess.breakfast_cutoff) at time zone 'Asia/Dhaka' then
    raise exception 'meal_locked';
  end if;
  if (new.dinner, new.guest_dinner) is distinct from (old.dinner, old.guest_dinner)
     and now() >= (new.date + v_mess.dinner_cutoff) at time zone 'Asia/Dhaka' then
    raise exception 'meal_locked';
  end if;
  return new;
end
$$;

create function private.guard_member_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.mess_id, new.user_id) is distinct from (old.mess_id, old.user_id) then
    raise exception 'member_immutable';
  end if;
  if not (private.is_system() or private.is_mess_manager(old.mess_id))
     and (new.role, new.left_on, new.joined_on) is distinct from (old.role, old.left_on, old.joined_on) then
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

-- Keep meal rows in line with each member's stay and defaults (open months only).
create function private.sync_member_meals() returns trigger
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

  if tg_op = 'UPDATE' and new.default_breakfast is distinct from old.default_breakfast then
    update public.meals ml set breakfast = new.default_breakfast::int
    from public.months mo, public.messes m
    where ml.month_id = mo.id and mo.status = 'open' and m.id = ml.mess_id and ml.member_id = new.id
      and now() < ((ml.date - 1) + m.breakfast_cutoff) at time zone 'Asia/Dhaka';
  end if;
  if tg_op = 'UPDATE' and new.default_dinner is distinct from old.default_dinner then
    update public.meals ml set dinner = new.default_dinner::int
    from public.months mo, public.messes m
    where ml.month_id = mo.id and mo.status = 'open' and m.id = ml.mess_id and ml.member_id = new.id
      and now() < (ml.date + m.dinner_cutoff) at time zone 'Asia/Dhaka';
  end if;
  return null;
end
$$;

-- Triggers fire in name order: a_ (derive) → b_ (rules) → c_ (closed month) → z_ (audit).
create trigger a_derive_month before insert or update of date on public.bazar_entries
  for each row execute function private.derive_month();
create trigger b_entry_status before insert or update on public.bazar_entries
  for each row execute function private.entry_status();
create trigger c_guard_closed before insert or update or delete on public.bazar_entries
  for each row execute function private.guard_closed_month();

create trigger a_derive_month before insert or update of date on public.deposits
  for each row execute function private.derive_month();
create trigger b_entry_status before insert or update on public.deposits
  for each row execute function private.entry_status();
create trigger c_guard_closed before insert or update or delete on public.deposits
  for each row execute function private.guard_closed_month();

create trigger b_bill_defaults before insert or update on public.bills
  for each row execute function private.bill_defaults();
create trigger c_guard_closed before insert or update or delete on public.bills
  for each row execute function private.guard_closed_month();

create trigger b_guard_meal before update on public.meals
  for each row execute function private.guard_meal_update();
create trigger c_guard_closed before insert or update or delete on public.meals
  for each row execute function private.guard_closed_month();

create trigger b_guard_member before update on public.mess_members
  for each row execute function private.guard_member_update();
create trigger y_sync_member_meals after insert or update on public.mess_members
  for each row execute function private.sync_member_meals();

create trigger z_audit after insert or update or delete on public.messes
  for each row execute function private.audit();
create trigger z_audit after insert or update or delete on public.mess_members
  for each row execute function private.audit();
create trigger z_audit after insert or update or delete on public.months
  for each row execute function private.audit();
create trigger z_audit after insert or update or delete on public.opening_balances
  for each row execute function private.audit();
create trigger z_audit after insert or update or delete on public.meals
  for each row execute function private.audit();
create trigger z_audit after insert or update or delete on public.bazar_entries
  for each row execute function private.audit();
create trigger z_audit after insert or update or delete on public.bazar_duty
  for each row execute function private.audit();
create trigger z_audit after insert or update or delete on public.bill_categories
  for each row execute function private.audit();
create trigger z_audit after insert or update or delete on public.bills
  for each row execute function private.audit();
create trigger z_audit after insert or update or delete on public.deposits
  for each row execute function private.audit();

-- ---------------------------------------------------------------- RPC functions
create function public.create_mess(p_name text, p_display_name text, p_address text default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_mess uuid;
begin
  if v_uid is null then
    raise exception 'not_signed_in';
  end if;
  if exists (select 1 from public.mess_members where user_id = v_uid and left_on is null) then
    raise exception 'already_in_mess';
  end if;
  insert into public.messes (name, address, invite_code, created_by)
  values (trim(p_name), nullif(trim(p_address), ''), private.new_invite_code(), v_uid)
  returning id into v_mess;
  insert into public.mess_members (mess_id, user_id, display_name, role, joined_on)
  values (v_mess, v_uid, trim(p_display_name), 'manager', public.dhaka_today());
  insert into public.bill_categories (mess_id, key)
  select v_mess, k from unnest(array['rent', 'gas', 'electricity', 'internet', 'cook', 'other']) k;
  perform private.ensure_months(v_mess);
  return v_mess;
end
$$;

create function public.ensure_months(p_mess_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_read_mess(p_mess_id) then
    raise exception 'not_member';
  end if;
  perform private.ensure_months(p_mess_id);
end
$$;

create function public.request_join(p_code text, p_display_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_mess public.messes;
begin
  if v_uid is null then
    raise exception 'not_signed_in';
  end if;
  select * into v_mess from public.messes where invite_code = upper(trim(p_code)) and not disabled;
  if v_mess.id is null then
    raise exception 'invalid_code';
  end if;
  if exists (select 1 from public.mess_members where user_id = v_uid and left_on is null) then
    raise exception 'already_in_mess';
  end if;
  -- One pending request at a time: a new request replaces an older one.
  delete from public.join_requests where user_id = v_uid and status = 'pending';
  insert into public.join_requests (mess_id, user_id, display_name)
  values (v_mess.id, v_uid, trim(p_display_name));
  return v_mess.name;
end
$$;

create function public.decide_join(p_request_id uuid, p_approve boolean) returns void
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
    insert into public.mess_members (mess_id, user_id, display_name, joined_on)
    values (r.mess_id, r.user_id, r.display_name, public.dhaka_today());
  end if;
  update public.join_requests
  set status = case when p_approve then 'approved'::public.request_status else 'rejected' end,
      decided_by = (select auth.uid()),
      decided_at = now()
  where id = r.id;
end
$$;

create function public.regenerate_invite_code(p_mess_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_code text := private.new_invite_code();
begin
  if not private.is_mess_manager(p_mess_id) then
    raise exception 'not_manager';
  end if;
  update public.messes set invite_code = v_code where id = p_mess_id;
  return v_code;
end
$$;

create function public.reopen_month(p_month_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  mo public.months;
begin
  select * into mo from public.months where id = p_month_id for update;
  if mo.id is null or not private.is_mess_manager(mo.mess_id) then
    raise exception 'not_manager';
  end if;
  if mo.status <> 'closed' then
    raise exception 'month_not_closed';
  end if;
  if char_length(trim(coalesce(p_reason, ''))) not between 3 and 300 then
    raise exception 'reason_required';
  end if;
  if exists (
    select 1 from public.months
    where mess_id = mo.mess_id and status = 'closed'
      and make_date(year, month, 1) > make_date(mo.year, mo.month, 1)
  ) then
    raise exception 'later_month_closed';
  end if;
  update public.months
  set status = 'open', closed_at = null, closed_by = null, reopen_reason = trim(p_reason)
  where id = mo.id;
end
$$;

-- Called only by the server (service role) after it computed balances with src/lib/ledger.
-- p_balances: {"<member id>": <closing balance in poisha>, ...}
create function public.close_month(p_month_id uuid, p_actor uuid, p_balances jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  mo public.months;
  v_next uuid;
  v_first_next date;
  v_sum bigint;
  v_cash bigint;
begin
  select * into mo from public.months where id = p_month_id for update;
  if mo.id is null then
    raise exception 'not_found';
  end if;
  if not exists (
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
    - coalesce((select sum(amount_poisha) from public.bills
                where month_id = mo.id and paid_by_member_id is null), 0)
    into v_cash;
  if v_sum <> v_cash then
    raise exception 'balance_mismatch';
  end if;

  perform set_config('mess.actor', p_actor::text, true);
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

-- ---------------------------------------------------------------- privileges
revoke all on all tables in schema public from anon;
-- Supabase grants EXECUTE on new public functions to anon and authenticated by default; take it all back
-- and grant only what each role needs.
revoke all on all functions in schema public from anon, authenticated, public;
revoke all on all functions in schema private from anon, public;
-- Only the RLS helpers run as the signed-in user; everything else runs inside security definer code.
grant execute on function private.can_read_mess(uuid) to authenticated, service_role;
grant execute on function private.my_member_id(uuid) to authenticated, service_role;
grant execute on function private.is_mess_manager(uuid) to authenticated, service_role;

grant execute on function public.dhaka_today() to authenticated, service_role;
grant execute on function public.create_mess(text, text, text) to authenticated;
grant execute on function public.ensure_months(uuid) to authenticated;
grant execute on function public.request_join(text, text) to authenticated;
grant execute on function public.decide_join(uuid, boolean) to authenticated;
grant execute on function public.regenerate_invite_code(uuid) to authenticated;
grant execute on function public.reopen_month(uuid, text) to authenticated;
grant execute on function public.close_month(uuid, uuid, jsonb) to service_role;

-- Column-level limits on what signed-in users may write directly.
revoke insert, update, delete on public.profiles from authenticated;
grant update (name, locale) on public.profiles to authenticated;

revoke insert, update, delete on public.messes from authenticated;
grant update (name, address, breakfast_cutoff, dinner_cutoff) on public.messes to authenticated;

revoke insert, update, delete on public.mess_members from authenticated;
grant insert (mess_id, display_name, joined_on, default_breakfast, default_dinner) on public.mess_members to authenticated;
grant update (display_name, role, joined_on, left_on, default_breakfast, default_dinner) on public.mess_members to authenticated;

revoke insert, update, delete on public.meals from authenticated;
grant update (breakfast, dinner, guest_breakfast, guest_dinner) on public.meals to authenticated;

revoke insert, update, delete on public.join_requests from authenticated;
revoke insert, update, delete on public.months from authenticated;
revoke insert, update, delete on public.opening_balances from authenticated;
revoke insert, update, delete on public.audit_log from authenticated;
revoke insert, update, delete on public.sheet_sync_state from authenticated;

-- ---------------------------------------------------------------- row level security
alter table public.profiles enable row level security;
alter table public.messes enable row level security;
alter table public.mess_members enable row level security;
alter table public.join_requests enable row level security;
alter table public.months enable row level security;
alter table public.opening_balances enable row level security;
alter table public.meals enable row level security;
alter table public.bazar_entries enable row level security;
alter table public.bazar_duty enable row level security;
alter table public.bill_categories enable row level security;
alter table public.bills enable row level security;
alter table public.deposits enable row level security;
alter table public.audit_log enable row level security;
alter table public.sheet_sync_state enable row level security;

create policy "own profile" on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy "update own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "members read their mess" on public.messes for select to authenticated
  using (private.can_read_mess(id));
create policy "managers update their mess" on public.messes for update to authenticated
  using (private.is_mess_manager(id)) with check (private.is_mess_manager(id));

create policy "members read members" on public.mess_members for select to authenticated
  using (private.can_read_mess(mess_id));
create policy "managers add offline members" on public.mess_members for insert to authenticated
  with check (private.is_mess_manager(mess_id) and user_id is null);
create policy "managers or self update member" on public.mess_members for update to authenticated
  using (private.is_mess_manager(mess_id) or user_id = (select auth.uid()))
  with check (private.is_mess_manager(mess_id) or user_id = (select auth.uid()));

create policy "own or managed join requests" on public.join_requests for select to authenticated
  using (user_id = (select auth.uid()) or private.is_mess_manager(mess_id));

create policy "members read months" on public.months for select to authenticated
  using (private.can_read_mess(mess_id));
create policy "members read opening balances" on public.opening_balances for select to authenticated
  using (private.can_read_mess(mess_id));

create policy "members read meals" on public.meals for select to authenticated
  using (private.can_read_mess(mess_id));
create policy "own or managed meals" on public.meals for update to authenticated
  using (private.is_mess_manager(mess_id) or member_id = private.my_member_id(mess_id))
  with check (private.is_mess_manager(mess_id) or member_id = private.my_member_id(mess_id));

create policy "members read bazar" on public.bazar_entries for select to authenticated
  using (private.can_read_mess(mess_id));
create policy "members add bazar" on public.bazar_entries for insert to authenticated
  with check (
    private.is_mess_manager(mess_id)
    or (private.my_member_id(mess_id) is not null
        and (paid_by_member_id is null or paid_by_member_id = private.my_member_id(mess_id)))
  );
create policy "managers or own pending bazar update" on public.bazar_entries for update to authenticated
  using (private.is_mess_manager(mess_id) or (created_by = (select auth.uid()) and status = 'pending'))
  with check (
    private.is_mess_manager(mess_id)
    or (created_by = (select auth.uid())
        and (paid_by_member_id is null or paid_by_member_id = private.my_member_id(mess_id)))
  );
create policy "managers or own pending bazar delete" on public.bazar_entries for delete to authenticated
  using (private.is_mess_manager(mess_id) or (created_by = (select auth.uid()) and status = 'pending'));

create policy "members read duty" on public.bazar_duty for select to authenticated
  using (private.can_read_mess(mess_id));
create policy "managers write duty" on public.bazar_duty for all to authenticated
  using (private.is_mess_manager(mess_id)) with check (private.is_mess_manager(mess_id));

create policy "members read categories" on public.bill_categories for select to authenticated
  using (private.can_read_mess(mess_id));
create policy "managers write categories" on public.bill_categories for all to authenticated
  using (private.is_mess_manager(mess_id)) with check (private.is_mess_manager(mess_id));

create policy "members read bills" on public.bills for select to authenticated
  using (private.can_read_mess(mess_id));
create policy "managers write bills" on public.bills for all to authenticated
  using (private.is_mess_manager(mess_id)) with check (private.is_mess_manager(mess_id));

create policy "members read deposits" on public.deposits for select to authenticated
  using (private.can_read_mess(mess_id));
create policy "members add own deposits" on public.deposits for insert to authenticated
  with check (
    private.is_mess_manager(mess_id)
    or (member_id = private.my_member_id(mess_id) and type = 'deposit')
  );
create policy "managers or own pending deposit update" on public.deposits for update to authenticated
  using (private.is_mess_manager(mess_id) or (created_by = (select auth.uid()) and status = 'pending'))
  with check (
    private.is_mess_manager(mess_id)
    or (member_id = private.my_member_id(mess_id) and type = 'deposit')
  );
create policy "managers or own pending deposit delete" on public.deposits for delete to authenticated
  using (private.is_mess_manager(mess_id) or (created_by = (select auth.uid()) and status = 'pending'));

create policy "members read activity" on public.audit_log for select to authenticated
  using (private.can_read_mess(mess_id));

create policy "managers read sync state" on public.sheet_sync_state for select to authenticated
  using (private.is_mess_manager(mess_id));
