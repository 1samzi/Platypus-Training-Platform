-- When did the caller's current auth session start? Used to cap session length
-- server-side (30 days remembered, 12 hours otherwise) regardless of cookies.
create function public.my_session_started_at()
returns timestamptz
language sql stable security definer set search_path = ''
as $$
  select s.created_at
  from auth.sessions s
  where s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid
    and s.user_id = auth.uid()
$$;

revoke all on function public.my_session_started_at() from public, anon;
grant execute on function public.my_session_started_at() to authenticated;
