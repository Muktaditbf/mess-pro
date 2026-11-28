-- Email invites, sign-ins in the activity log, receipt photo storage.

create function private.try_uuid(p text) returns uuid
language plpgsql immutable set search_path = '' as $$
begin
  return p::uuid;
exception when others then
  return null;
end
$$;

-- ---------------------------------------------------------------- sign-ins
alter table public.audit_log drop constraint audit_log_action_check;
alter table public.audit_log add constraint audit_log_action_check
  check (action in ('INSERT', 'UPDATE', 'DELETE', 'SIGN_IN'));

create function public.log_sign_in() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    return;
  end if;
  insert into public.audit_log (mess_id, actor_id, table_name, action)
  select (
    select mess_id from public.mess_members
    where user_id = v_uid and (left_on is null or left_on >= public.dhaka_today())
    limit 1
  ), v_uid, 'auth', 'SIGN_IN';
end
$$;

-- ---------------------------------------------------------------- email invites
create table public.mess_invites (
  id uuid primary key default gen_random_uuid(),
  mess_id uuid not null references public.messes (id) on delete cascade,
  email text not null check (
    email = lower(email) and char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
  ),
  display_name text not null check (char_length(trim(display_name)) between 1 and 60),
  role public.mess_role not null default 'member',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (mess_id, email)
);

create function private.invite_defaults() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.created_by := private.current_actor();
  new.email := lower(trim(new.email));
  return new;
end
$$;

create trigger b_invite_defaults before insert on public.mess_invites
  for each row execute function private.invite_defaults();
create trigger z_audit after insert or update or delete on public.mess_invites
  for each row execute function private.audit();
create trigger z_audit after insert or update or delete on public.join_requests
  for each row execute function private.audit();

alter table public.mess_invites enable row level security;
revoke all on public.mess_invites from anon;
revoke insert, update, delete on public.mess_invites from authenticated;
grant insert (mess_id, email, display_name, role) on public.mess_invites to authenticated;
grant delete on public.mess_invites to authenticated;

create policy "managers read invites" on public.mess_invites for select to authenticated
  using (private.is_mess_manager(mess_id));
create policy "managers add invites" on public.mess_invites for insert to authenticated
  with check (private.is_mess_manager(mess_id));
create policy "managers cancel invites" on public.mess_invites for delete to authenticated
  using (private.is_mess_manager(mess_id));

-- Called after sign-in (and from the welcome page): joins the mess the user's email was invited to.
create function public.accept_email_invite() returns uuid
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
  insert into public.mess_members (mess_id, user_id, display_name, role, joined_on)
  values (v_invite.mess_id, v_uid, v_invite.display_name, v_invite.role, public.dhaka_today());
  -- The join itself is logged (mess_members insert); clearing the used invite isn't an event of its own.
  perform set_config('mess.system', 'on', true);
  delete from public.mess_invites where email = v_email;
  delete from public.join_requests where user_id = v_uid and status = 'pending';
  perform set_config('mess.system', 'off', true);
  return v_invite.mess_id;
end
$$;

revoke all on function public.log_sign_in() from anon, authenticated, public;
revoke all on function public.accept_email_invite() from anon, authenticated, public;
grant execute on function public.log_sign_in() to authenticated;
grant execute on function public.accept_email_invite() to authenticated;
revoke all on function private.try_uuid(text) from anon, public;
grant execute on function private.try_uuid(text) to authenticated, service_role;

-- ---------------------------------------------------------------- receipt photos
-- Private bucket; files live at "<mess id>/<random>.jpg"; access follows mess membership.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 2097152, array['image/jpeg', 'image/webp', 'image/png'])
on conflict (id) do nothing;

create policy "members read receipts" on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and private.can_read_mess(private.try_uuid((storage.foldername(name))[1])));
create policy "members upload receipts" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'receipts'
    and private.my_member_id(private.try_uuid((storage.foldername(name))[1])) is not null
  );
create policy "managers delete receipts" on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and private.is_mess_manager(private.try_uuid((storage.foldername(name))[1])));
