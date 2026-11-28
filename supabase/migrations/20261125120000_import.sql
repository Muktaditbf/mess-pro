-- Round 2, phase 3: importing a month from an Excel file or a Google Sheet (2026-11-25).

-- Rows that came from an import carry a key. Importing the same month again replaces those rows (so nothing is
-- counted twice); rows entered in the app (no key) are never touched by an import.
alter table public.deposits add column import_key text;
alter table public.bazar_entries add column import_key text;
alter table public.bills add column import_key text;
alter table public.bill_payments add column import_key text;

-- One activity entry describes a whole import.
alter table public.audit_log drop constraint audit_log_action_check;
alter table public.audit_log add constraint audit_log_action_check
  check (action in ('INSERT', 'UPDATE', 'DELETE', 'SIGN_IN', 'IMPORT'));

-- How a sheet spells a member ("tanvir", "habib vai"), remembered after an import so the next one matches.
create table public.member_aliases (
  mess_id uuid not null references public.messes (id) on delete cascade,
  alias text not null check (char_length(alias) between 1 and 60),
  member_id uuid not null,
  primary key (mess_id, alias),
  foreign key (member_id, mess_id) references public.mess_members (id, mess_id) on delete cascade
);
alter table public.member_aliases enable row level security;
revoke all on public.member_aliases from anon;
revoke insert, update, delete on public.member_aliases from authenticated;
create policy "members read aliases" on public.member_aliases for select to authenticated
  using (private.can_read_mess(mess_id));

-- A parsed sheet waiting for the manager to check the preview. Written and read by the server only.
create table public.import_drafts (
  id uuid primary key default gen_random_uuid(),
  mess_id uuid not null references public.messes (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  source text not null check (source in ('excel', 'google', 'sheet_edits')),
  plan jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.import_drafts enable row level security;
revoke all on public.import_drafts from anon, authenticated;

-- Applies a checked import in one transaction (service role only; the server checked the manager and built the
-- plan from the sheet). Member references in the plan are member ids, or "new:<n>" for people the manager chose
-- to add. One activity entry describes the whole import.
--
-- p_plan = {
--   "new_members": [{"key": "new:0", "name": "Nabil", "joined_on": "2026-11-01"}],
--   "joined_on":   [{"member": "<id>", "joined_on": "2026-11-01"}],     -- move a join date earlier
--   "meals":       [{"member": "<id>", "date": "2026-11-03", "b": 1, "d": 1, "gb": 0, "gd": 0}],
--   "deposits":    null | [{"member": "<id>", "date": "...", "amount": 39900, "type": "deposit"}], -- null = leave alone
--   "bazar":       null | [{"date": "...", "amount": 107400, "note": "...", "shoppers": ["<id>"]}],
--   "bills":       null | [{"category_key": "rent"|null, "category_name": "..."|null, "amount": 2950000,
--                           "collector": "<id>"|null, "shares": {"<id>": 400000}, "paid": true}],
--   "aliases":     [{"alias": "tanvir", "member": "<id>"}],
--   "summary":     {"meals": 150, "deposits": 17, ...}                   -- for the activity entry
-- }
create function public.apply_import(p_mess_id uuid, p_month_id uuid, p_actor uuid, p_plan jsonb)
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
  if not exists (
    select 1 from public.mess_members
    where mess_id = p_mess_id and user_id = p_actor and role = 'manager' and left_on is null
  ) then
    raise exception 'not_manager';
  end if;

  perform set_config('mess.actor', p_actor::text, true);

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

-- "new:<n>" → the id created for it; otherwise the id itself, checked to belong to this mess.
create function private.import_member(p_ref text, p_ids jsonb, p_mess_id uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if p_ref is null then
    return null;
  end if;
  v_id := coalesce((p_ids ->> p_ref)::uuid, private.try_uuid(p_ref));
  if v_id is null or not exists (select 1 from public.mess_members where id = v_id and mess_id = p_mess_id) then
    raise exception 'invalid';
  end if;
  return v_id;
end
$$;

revoke all on function public.apply_import(uuid, uuid, uuid, jsonb) from anon, authenticated, public;
grant execute on function public.apply_import(uuid, uuid, uuid, jsonb) to service_role;
revoke all on function private.import_member(text, jsonb, uuid) from anon, authenticated, public;

-- Hand edits in the app's Google Sheet tab: before rewriting a tab, the server compares it with what it wrote
-- last time (last_hash). If someone changed it, the tab is left alone and the edits wait for a manager to review
-- (edits_draft_id: an import draft built from the tab), instead of being overwritten.
alter table public.sheet_sync_state
  add column last_hash text,
  add column edits_draft_id uuid references public.import_drafts (id) on delete set null;
alter table public.messes drop constraint messes_sheet_status_check;
alter table public.messes add constraint messes_sheet_status_check
  check (sheet_status in ('disconnected', 'connected', 'error', 'edited'));
