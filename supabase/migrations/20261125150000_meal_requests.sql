-- Meal changes by members need approval (2026-11-25, the user's rule): a member's change to a day's meals or
-- guests, their regular meals, or an away plan becomes a request; the owner or a manager approves or rejects it.
-- Managers' own changes apply at once. Every day still starts from each person's regular meals (2 by default).

create table public.meal_requests (
  id uuid primary key default gen_random_uuid(),
  mess_id uuid not null references public.messes (id) on delete cascade,
  member_id uuid not null,
  kind text not null check (kind in ('day', 'default')),
  date date, -- the day ('day' requests); null for regular meals
  -- What the member asks for. 'day': any of breakfast, dinner (0, 0.5, 1), guest_breakfast, guest_dinner (0–20).
  -- 'default': default_breakfast, default_dinner (true/false).
  change jsonb not null,
  status public.entry_status not null default 'pending',
  created_by uuid references public.profiles (id) on delete set null,
  decided_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  check ((kind = 'day') = (date is not null)),
  foreign key (member_id, mess_id) references public.mess_members (id, mess_id) on delete cascade
);
-- One open request per person and day (and one for regular meals); a new ask updates it.
create unique index meal_requests_one_pending on public.meal_requests (member_id, kind, coalesce(date, '1900-01-01'))
  where status = 'pending';
create index on public.meal_requests (mess_id, status);

alter table public.meal_requests enable row level security;
revoke all on public.meal_requests from anon;
revoke insert, update, delete on public.meal_requests from authenticated;
create policy "members read meal requests" on public.meal_requests for select to authenticated
  using (private.can_read_mess(mess_id));
create trigger z_audit after insert or update or delete on public.meal_requests
  for each row execute function private.audit();

-- Members can no longer change meals or their regular meals directly; managers (and the server) still can.
create or replace function private.guard_meal_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.mess_id, new.month_id, new.member_id, new.date)
     is distinct from (old.mess_id, old.month_id, old.member_id, old.date) then
    raise exception 'meal_row_immutable';
  end if;
  new.updated_at := now();
  if private.is_system() or private.is_mess_manager(new.mess_id) then
    return new;
  end if;
  raise exception 'needs_approval';
end
$$;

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
     and (new.role, new.left_on, new.joined_on, new.sort_order, new.default_breakfast, new.default_dinner)
         is distinct from
         (old.role, old.left_on, old.joined_on, old.sort_order, old.default_breakfast, old.default_dinner) then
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

-- Is this meal of this day still open for members (before its cutoff)?
create function private.meal_open(p_mess_id uuid, p_date date, p_meal text) returns boolean
language sql stable security definer set search_path = '' as $$
  select now() < case when p_meal = 'breakfast'
                      then ((p_date - 1) + m.breakfast_cutoff) at time zone 'Asia/Dhaka'
                      else (p_date + m.dinner_cutoff) at time zone 'Asia/Dhaka' end
  from public.messes m where m.id = p_mess_id
$$;
revoke all on function private.meal_open(uuid, date, text) from anon, authenticated, public;

-- A member asks to change one of their own days. Asks for meals already locked are refused; asking again for the
-- same day updates the request; asking for what the day already has withdraws it.
create function public.request_meal_change(p_date date, p_change jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_me public.mess_members;
  v_row public.meals;
  v_req public.meal_requests;
  v_change jsonb;
  k text;
begin
  select mm.* into v_me from public.mess_members mm
  where mm.user_id = (select auth.uid()) and (mm.left_on is null or mm.left_on >= public.dhaka_today())
  order by mm.left_on nulls first limit 1;
  if v_me.id is null then
    raise exception 'not_member';
  end if;
  select * into v_row from public.meals where member_id = v_me.id and date = p_date;
  if v_row.id is null then
    raise exception 'not_allowed';
  end if;
  if p_change is null or jsonb_typeof(p_change) <> 'object' or p_change = '{}'::jsonb then
    raise exception 'invalid';
  end if;
  for k in select jsonb_object_keys(p_change) loop
    if k in ('breakfast', 'dinner') then
      if (p_change ->> k) not in ('0', '0.5', '1') then raise exception 'invalid'; end if;
    elsif k in ('guest_breakfast', 'guest_dinner') then
      if (p_change ->> k) !~ '^\d+$' or (p_change ->> k)::int > 20 then raise exception 'invalid'; end if;
    else
      raise exception 'invalid';
    end if;
    if not private.meal_open(v_me.mess_id, p_date, case when k like '%breakfast' then 'breakfast' else 'dinner' end) then
      raise exception 'meal_locked';
    end if;
  end loop;

  select * into v_req from public.meal_requests
  where member_id = v_me.id and kind = 'day' and date = p_date and status = 'pending' for update;
  v_change := coalesce(v_req.change, '{}'::jsonb) || p_change;
  -- Drop parts that ask for what the day already has.
  for k in select jsonb_object_keys(v_change) loop
    if (v_change ->> k)::numeric = (to_jsonb(v_row) ->> k)::numeric then
      v_change := v_change - k;
    end if;
  end loop;

  perform set_config('mess.actor', (select auth.uid())::text, true);
  if v_change = '{}'::jsonb then
    if v_req.id is not null then
      delete from public.meal_requests where id = v_req.id;
    end if;
    return 'same';
  end if;
  if v_req.id is null then
    insert into public.meal_requests (mess_id, member_id, kind, date, change, created_by)
    values (v_me.mess_id, v_me.id, 'day', p_date, v_change, (select auth.uid()));
  else
    update public.meal_requests set change = v_change, created_at = now() where id = v_req.id;
  end if;
  return 'pending';
end
$$;

-- A member asks to change their regular meals (what each new day starts with).
create function public.request_default_change(p_breakfast boolean, p_dinner boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_me public.mess_members;
  v_req uuid;
begin
  select mm.* into v_me from public.mess_members mm
  where mm.user_id = (select auth.uid()) and mm.left_on is null limit 1;
  if v_me.id is null then
    raise exception 'not_member';
  end if;
  if p_breakfast is null or p_dinner is null then
    raise exception 'invalid';
  end if;
  perform set_config('mess.actor', (select auth.uid())::text, true);
  select id into v_req from public.meal_requests
  where member_id = v_me.id and kind = 'default' and status = 'pending' for update;
  if (p_breakfast, p_dinner) = (v_me.default_breakfast, v_me.default_dinner) then
    delete from public.meal_requests where id = v_req;
    return 'same';
  end if;
  if v_req is null then
    insert into public.meal_requests (mess_id, member_id, kind, change, created_by)
    values (v_me.mess_id, v_me.id, 'default',
            jsonb_build_object('default_breakfast', p_breakfast, 'default_dinner', p_dinner), (select auth.uid()));
  else
    update public.meal_requests
    set change = jsonb_build_object('default_breakfast', p_breakfast, 'default_dinner', p_dinner), created_at = now()
    where id = v_req;
  end if;
  return 'pending';
end
$$;

-- The owner or a manager decides. Approving applies the change (even after the cutoff: managers may change any day).
create function public.decide_meal_request(p_id uuid, p_approve boolean) returns void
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
    perform set_config('mess.system', 'on', true); -- the approval itself is what Activity shows
    if r.kind = 'day' then
      if exists (select 1 from public.months mo join public.meals x on x.month_id = mo.id
                 where x.member_id = r.member_id and x.date = r.date and mo.status = 'closed') then
        raise exception 'month_closed';
      end if;
      update public.meals set
        breakfast = coalesce((r.change ->> 'breakfast')::numeric, breakfast),
        dinner = coalesce((r.change ->> 'dinner')::numeric, dinner),
        guest_breakfast = coalesce((r.change ->> 'guest_breakfast')::int, guest_breakfast),
        guest_dinner = coalesce((r.change ->> 'guest_dinner')::int, guest_dinner)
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

-- The member takes back their own request while it waits.
create function public.cancel_meal_request(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('mess.actor', (select auth.uid())::text, true);
  delete from public.meal_requests r
  where r.id = p_id and r.status = 'pending'
    and (r.created_by = (select auth.uid()) or private.is_mess_manager(r.mess_id));
  if not found then
    raise exception 'not_allowed';
  end if;
end
$$;

revoke all on function public.request_meal_change(date, jsonb) from anon, authenticated, public;
revoke all on function public.request_default_change(boolean, boolean) from anon, authenticated, public;
revoke all on function public.decide_meal_request(uuid, boolean) from anon, authenticated, public;
revoke all on function public.cancel_meal_request(uuid) from anon, authenticated, public;
grant execute on function public.request_meal_change(date, jsonb) to authenticated;
grant execute on function public.request_default_change(boolean, boolean) to authenticated;
grant execute on function public.decide_meal_request(uuid, boolean) to authenticated;
grant execute on function public.cancel_meal_request(uuid) to authenticated;

-- An email invite for a member without an account: the name typed in the invite becomes their name when they
-- join (so "Demo member 1" becomes "Rakib"). Before, the member's old name was kept.
create or replace function private.invite_defaults() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.created_by := private.current_actor();
  new.email := lower(trim(new.email));
  if new.member_id is not null and not exists (
    select 1 from public.mess_members
    where id = new.member_id and mess_id = new.mess_id and user_id is null and left_on is null
  ) then
    raise exception 'invalid';
  end if;
  return new;
end
$$;
revoke all on function private.invite_defaults() from anon, authenticated, public;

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
  else
    -- They take over the member row: their name and role from the invite, history kept. (System mode: a new
    -- member may not change their own role; the manager chose it in the invite.)
    perform set_config('mess.system', 'on', true);
    update public.mess_members
    set display_name = trim(v_invite.display_name), role = v_invite.role
    where id = v_invite.member_id
      and (display_name, role) is distinct from (trim(v_invite.display_name), v_invite.role);
  end if;
  perform set_config('mess.system', 'on', true);
  delete from public.mess_invites where email = v_email;
  delete from public.join_requests where user_id = v_uid and status = 'pending';
  perform set_config('mess.system', 'off', true);
  return v_invite.mess_id;
end
$$;
