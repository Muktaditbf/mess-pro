-- Lets someone waiting to join see which mess they asked for (they can't read the mess itself yet).
create function public.my_join_request()
returns table (id uuid, mess_name text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select jr.id, m.name, jr.created_at
  from public.join_requests jr
  join public.messes m on m.id = jr.mess_id
  where jr.user_id = (select auth.uid()) and jr.status = 'pending'
$$;

revoke all on function public.my_join_request() from anon, authenticated, public;
grant execute on function public.my_join_request() to authenticated;
