-- Platypus Academy · Milestone 1 · foundation, identity and access
--
-- Principles (see docs/SECURITY.md):
--   * Roles and active status are read from public.memberships on every request,
--     never from JWT claims, so role changes and deactivation take effect at once.
--   * Learners can read only their own rows. Admin privileges additionally require
--     an MFA-verified session (aal2).
--   * All membership/invite mutations go through SECURITY DEFINER functions that
--     re-check authorization, so the rules live in the database, not just the app.
--   * Audit events are written by the database and are append-only.

create extension if not exists pgcrypto with schema extensions;

-- Helper functions live in a schema that is not exposed through the Data API.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

create type public.app_role as enum ('admin', 'sales', 'tech');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.organizations (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) between 1 and 120),
  timezone   text not null default 'America/Edmonton',
  created_at timestamptz not null default now()
);

create table public.memberships (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations (id) on delete restrict,
  user_id        uuid not null references auth.users (id) on delete cascade,
  email          text not null check (email = lower(trim(email)) and email like '%_@_%'),
  display_name   text not null check (length(trim(display_name)) between 1 and 80),
  role           public.app_role not null,
  active         boolean not null default true,
  invited_at     timestamptz,
  joined_at      timestamptz not null default now(),
  deactivated_at timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (org_id, user_id),
  -- v1 is single-organization: one membership per login (DECISIONS.md D-004).
  unique (user_id),
  unique (org_id, email),
  unique (org_id, id)
);

create table public.cohorts (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations (id) on delete restrict,
  label      text not null check (length(trim(label)) between 1 and 80),
  start_date date,
  created_at timestamptz not null default now(),
  unique (org_id, label),
  unique (org_id, id)
);

create table public.cohort_members (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null,
  cohort_id     uuid not null,
  membership_id uuid not null,
  created_at    timestamptz not null default now(),
  unique (cohort_id, membership_id),
  -- Same-organization foreign keys.
  foreign key (org_id, cohort_id) references public.cohorts (org_id, id) on delete cascade,
  foreign key (org_id, membership_id) references public.memberships (org_id, id) on delete cascade
);

create table public.invites (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references public.organizations (id) on delete restrict,
  email            text not null check (email = lower(trim(email)) and email like '%_@_%'),
  display_name     text not null check (length(trim(display_name)) between 1 and 80),
  role             public.app_role not null,
  cohort_id        uuid,
  -- SHA-256 of the token sent to the invitee. The raw token is never stored.
  token_hash       text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at       timestamptz not null,
  invited_by       uuid,
  accepted_at      timestamptz,
  accepted_user_id uuid references auth.users (id) on delete set null,
  revoked_at       timestamptz,
  created_at       timestamptz not null default now(),
  check (expires_at > created_at),
  check (not (accepted_at is not null and revoked_at is not null)),
  foreign key (org_id, cohort_id) references public.cohorts (org_id, id) on delete set null (cohort_id),
  foreign key (org_id, invited_by) references public.memberships (org_id, id) on delete set null (invited_by)
);

-- At most one open invite per email per organization. Resending revokes the old one.
create unique index invites_one_open_per_email
  on public.invites (org_id, email)
  where accepted_at is null and revoked_at is null;

create table public.audit_events (
  id          bigint generated always as identity primary key,
  org_id      uuid not null references public.organizations (id) on delete restrict,
  actor_user  uuid,            -- auth.uid() of the actor; null for server/system jobs
  action      text not null,
  target_type text not null,
  target_id   uuid,
  details     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

create index memberships_org_idx      on public.memberships (org_id, role, active);
create index cohort_members_member_ix on public.cohort_members (membership_id);
create index invites_org_idx          on public.invites (org_id, created_at desc);
create index audit_events_org_idx     on public.audit_events (org_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Authorization helpers (SECURITY DEFINER so they can read memberships without
-- recursing through RLS). All pin search_path.
-- ---------------------------------------------------------------------------

create function private.my_membership()
returns public.memberships
language sql stable security definer set search_path = ''
as $$
  select m.* from public.memberships m
  where m.user_id = auth.uid() and m.active
$$;

create function private.is_member(p_org uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.user_id = auth.uid() and m.org_id = p_org and m.active
  )
$$;

-- Admin privileges require an active admin membership AND an MFA-verified session.
create function private.is_admin(p_org uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
     and exists (
       select 1 from public.memberships m
       where m.user_id = auth.uid() and m.org_id = p_org and m.active and m.role = 'admin'
     )
$$;

create function private.audit(
  p_org uuid, p_action text, p_target_type text, p_target_id uuid, p_details jsonb default '{}'::jsonb
) returns void
language sql security definer set search_path = ''
as $$
  insert into public.audit_events (org_id, actor_user, action, target_type, target_id, details)
  values (p_org, auth.uid(), p_action, p_target_type, p_target_id, coalesce(p_details, '{}'::jsonb))
$$;

revoke all on all functions in schema private from public;
grant execute on function private.my_membership(), private.is_member(uuid), private.is_admin(uuid)
  to authenticated, service_role;
grant execute on function private.audit(uuid, text, text, uuid, jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- Integrity triggers
-- ---------------------------------------------------------------------------

create function private.touch_updated_at() returns trigger
language plpgsql set search_path = ''
as $$ begin new.updated_at := now(); return new; end $$;

create trigger memberships_touch before update on public.memberships
  for each row execute function private.touch_updated_at();

-- Identity columns of a membership never change.
create function private.memberships_guard() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.org_id <> old.org_id or new.user_id <> old.user_id or new.email <> old.email then
    raise exception 'membership identity is immutable' using errcode = '42501';
  end if;
  -- Never leave an organization without an active admin.
  if old.role = 'admin' and old.active and (new.role <> 'admin' or not new.active) then
    if not exists (
      select 1 from public.memberships m
      where m.org_id = old.org_id and m.id <> old.id and m.role = 'admin' and m.active
    ) then
      raise exception 'cannot remove the last active admin' using errcode = 'P0001', hint = 'last_admin';
    end if;
  end if;
  return new;
end $$;

create trigger memberships_guard before update on public.memberships
  for each row execute function private.memberships_guard();

-- Audit log is append-only, even for privileged roles.
create function private.audit_immutable() returns trigger
language plpgsql set search_path = ''
as $$ begin raise exception 'audit_events is append-only' using errcode = '42501'; end $$;

create trigger audit_events_no_update before update or delete on public.audit_events
  for each row execute function private.audit_immutable();
create trigger audit_events_no_truncate before truncate on public.audit_events
  for each statement execute function private.audit_immutable();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.organizations  enable row level security;
alter table public.memberships    enable row level security;
alter table public.cohorts        enable row level security;
alter table public.cohort_members enable row level security;
alter table public.invites        enable row level security;
alter table public.audit_events   enable row level security;

-- Start from zero: nothing is reachable through the Data API unless granted below.
revoke all on public.organizations, public.memberships, public.cohorts, public.cohort_members,
              public.invites, public.audit_events from anon, authenticated;

grant select on public.organizations, public.memberships, public.cohorts,
                public.cohort_members, public.invites, public.audit_events to authenticated;
-- Cohorts are simple reference data that admins manage directly (RLS-checked).
grant insert, update, delete on public.cohorts to authenticated;

create policy org_read on public.organizations for select to authenticated
  using (private.is_member(id));

create policy membership_read_self on public.memberships for select to authenticated
  using (user_id = auth.uid() and active);
create policy membership_read_admin on public.memberships for select to authenticated
  using (private.is_admin(org_id));

create policy cohort_read on public.cohorts for select to authenticated
  using (
    private.is_admin(org_id)
    or exists (
      select 1 from public.cohort_members cm
      join public.memberships m on m.id = cm.membership_id
      where cm.cohort_id = cohorts.id and m.user_id = auth.uid() and m.active
    )
  );
create policy cohort_admin_insert on public.cohorts for insert to authenticated
  with check (private.is_admin(org_id));
create policy cohort_admin_update on public.cohorts for update to authenticated
  using (private.is_admin(org_id)) with check (private.is_admin(org_id));
create policy cohort_admin_delete on public.cohorts for delete to authenticated
  using (private.is_admin(org_id));

create policy cohort_member_read on public.cohort_members for select to authenticated
  using (
    private.is_admin(org_id)
    or membership_id = (select (private.my_membership()).id)
  );

create policy invite_admin_read on public.invites for select to authenticated
  using (private.is_admin(org_id));

create policy audit_admin_read on public.audit_events for select to authenticated
  using (private.is_admin(org_id));

-- Audit cohort changes (direct table writes).
create function private.audit_cohorts() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform private.audit(old.org_id, 'cohort.delete', 'cohort', old.id, jsonb_build_object('label', old.label));
    return old;
  end if;
  perform private.audit(new.org_id, 'cohort.' || lower(tg_op), 'cohort', new.id, jsonb_build_object('label', new.label));
  return new;
end $$;

create trigger cohorts_audit after insert or update or delete on public.cohorts
  for each row execute function private.audit_cohorts();

-- ---------------------------------------------------------------------------
-- Admin operations (RPC). Each re-checks that the caller is an MFA-verified
-- admin of the target organization. Errors use stable hints for the UI.
-- ---------------------------------------------------------------------------

create function private.require_admin(p_org uuid) returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_admin(p_org) then
    raise exception 'admin privileges required' using errcode = '42501', hint = 'forbidden';
  end if;
end $$;

-- Create (or re-send) an invite. Any open invite for the same email is revoked,
-- which invalidates its token. The caller supplies only the token hash.
create function public.create_invite(
  p_email text, p_display_name text, p_role public.app_role,
  p_cohort_id uuid, p_token_hash text, p_ttl_hours int default 168
) returns public.invites
language plpgsql security definer set search_path = ''
as $$
declare
  me public.memberships := private.my_membership();
  v_email text := lower(trim(p_email));
  inv public.invites;
begin
  if me.id is null then
    raise exception 'not a member' using errcode = '42501', hint = 'forbidden';
  end if;
  perform private.require_admin(me.org_id);
  if p_ttl_hours not between 1 and 336 then
    raise exception 'invalid expiry' using errcode = '22023', hint = 'invalid_ttl';
  end if;
  if exists (select 1 from public.memberships m where m.org_id = me.org_id and m.email = v_email) then
    raise exception 'already a member' using errcode = '23505', hint = 'already_member';
  end if;
  if p_cohort_id is not null and not exists (
    select 1 from public.cohorts c where c.id = p_cohort_id and c.org_id = me.org_id
  ) then
    raise exception 'unknown cohort' using errcode = '22023', hint = 'invalid_cohort';
  end if;

  update public.invites set revoked_at = now()
   where org_id = me.org_id and email = v_email and accepted_at is null and revoked_at is null;

  insert into public.invites (org_id, email, display_name, role, cohort_id, token_hash, expires_at, invited_by)
  values (me.org_id, v_email, trim(p_display_name), p_role, p_cohort_id, p_token_hash,
          now() + make_interval(hours => p_ttl_hours), me.id)
  returning * into inv;

  perform private.audit(me.org_id, 'invite.create', 'invite', inv.id,
    jsonb_build_object('email', v_email, 'role', p_role, 'cohort_id', p_cohort_id));
  return inv;
end $$;

create function public.revoke_invite(p_invite_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me public.memberships := private.my_membership();
  inv public.invites;
begin
  select * into inv from public.invites where id = p_invite_id;
  if inv.id is null or me.id is null or inv.org_id <> me.org_id then
    raise exception 'not found' using errcode = 'P0002', hint = 'not_found';
  end if;
  perform private.require_admin(inv.org_id);
  if inv.accepted_at is not null or inv.revoked_at is not null then
    raise exception 'invite is no longer open' using errcode = 'P0001', hint = 'invite_closed';
  end if;
  update public.invites set revoked_at = now() where id = inv.id;
  perform private.audit(inv.org_id, 'invite.revoke', 'invite', inv.id, jsonb_build_object('email', inv.email));
end $$;

-- Activate / deactivate. Deactivation also deletes the user's auth sessions so
-- refresh tokens stop working immediately; RLS already denies data access.
create function public.set_member_active(p_membership_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me public.memberships := private.my_membership();
  target public.memberships;
begin
  select * into target from public.memberships where id = p_membership_id;
  if target.id is null or me.id is null or target.org_id <> me.org_id then
    raise exception 'not found' using errcode = 'P0002', hint = 'not_found';
  end if;
  perform private.require_admin(target.org_id);
  if target.user_id = auth.uid() then
    raise exception 'cannot change your own access' using errcode = '42501', hint = 'self_change';
  end if;
  if target.active = p_active then
    return;
  end if;

  update public.memberships
     set active = p_active,
         deactivated_at = case when p_active then null else now() end
   where id = target.id;

  if not p_active then
    delete from auth.sessions where user_id = target.user_id;
  end if;

  perform private.audit(target.org_id, case when p_active then 'member.reactivate' else 'member.deactivate' end,
    'membership', target.id, jsonb_build_object('email', target.email));
end $$;

create function public.set_member_role(p_membership_id uuid, p_role public.app_role) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me public.memberships := private.my_membership();
  target public.memberships;
begin
  select * into target from public.memberships where id = p_membership_id;
  if target.id is null or me.id is null or target.org_id <> me.org_id then
    raise exception 'not found' using errcode = 'P0002', hint = 'not_found';
  end if;
  perform private.require_admin(target.org_id);
  if target.user_id = auth.uid() then
    raise exception 'cannot change your own role' using errcode = '42501', hint = 'self_change';
  end if;
  if target.role = p_role then
    return;
  end if;
  update public.memberships set role = p_role where id = target.id;
  perform private.audit(target.org_id, 'member.role', 'membership', target.id,
    jsonb_build_object('email', target.email, 'from', target.role, 'to', p_role));
end $$;

-- Replace a member's cohort (v1 UI keeps one cohort per person; the table allows many).
create function public.set_member_cohort(p_membership_id uuid, p_cohort_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me public.memberships := private.my_membership();
  target public.memberships;
begin
  select * into target from public.memberships where id = p_membership_id;
  if target.id is null or me.id is null or target.org_id <> me.org_id then
    raise exception 'not found' using errcode = 'P0002', hint = 'not_found';
  end if;
  perform private.require_admin(target.org_id);
  if p_cohort_id is not null and not exists (
    select 1 from public.cohorts c where c.id = p_cohort_id and c.org_id = target.org_id
  ) then
    raise exception 'unknown cohort' using errcode = '22023', hint = 'invalid_cohort';
  end if;
  delete from public.cohort_members where membership_id = target.id;
  if p_cohort_id is not null then
    insert into public.cohort_members (org_id, cohort_id, membership_id)
    values (target.org_id, p_cohort_id, target.id);
  end if;
  perform private.audit(target.org_id, 'member.cohort', 'membership', target.id,
    jsonb_build_object('email', target.email, 'cohort_id', p_cohort_id));
end $$;

-- Server-only: atomically consume an invite and create the membership.
-- Called with the service role after the auth user has been created.
create function public.claim_invite(p_token_hash text, p_user_id uuid) returns public.memberships
language plpgsql security definer set search_path = ''
as $$
declare
  inv public.invites;
  mem public.memberships;
  v_email text;
begin
  update public.invites
     set accepted_at = now(), accepted_user_id = p_user_id
   where token_hash = p_token_hash
     and accepted_at is null and revoked_at is null and expires_at > now()
  returning * into inv;
  if inv.id is null then
    raise exception 'invite invalid, used, revoked or expired' using errcode = 'P0001', hint = 'invite_invalid';
  end if;

  select lower(u.email) into v_email from auth.users u where u.id = p_user_id;
  if v_email is distinct from inv.email then
    raise exception 'user does not match invite' using errcode = 'P0001', hint = 'invite_mismatch';
  end if;

  insert into public.memberships (org_id, user_id, email, display_name, role, invited_at)
  values (inv.org_id, p_user_id, inv.email, inv.display_name, inv.role, inv.created_at)
  returning * into mem;

  if inv.cohort_id is not null then
    insert into public.cohort_members (org_id, cohort_id, membership_id)
    values (inv.org_id, inv.cohort_id, mem.id);
  end if;

  insert into public.audit_events (org_id, actor_user, action, target_type, target_id, details)
  values (inv.org_id, p_user_id, 'invite.accept', 'membership', mem.id,
          jsonb_build_object('email', inv.email, 'role', inv.role, 'invite_id', inv.id));
  return mem;
end $$;

-- Server-only: bootstrap an organization and its first admin invite.
create function public.bootstrap_org(p_name text, p_email text, p_display_name text, p_token_hash text)
returns public.invites
language plpgsql security definer set search_path = ''
as $$
declare
  org public.organizations;
  inv public.invites;
begin
  select * into org from public.organizations where name = trim(p_name);
  if org.id is null then
    insert into public.organizations (name) values (trim(p_name)) returning * into org;
  end if;
  if exists (select 1 from public.memberships m where m.org_id = org.id and m.email = lower(trim(p_email))) then
    raise exception 'already a member' using errcode = '23505', hint = 'already_member';
  end if;
  update public.invites set revoked_at = now()
   where org_id = org.id and email = lower(trim(p_email)) and accepted_at is null and revoked_at is null;
  insert into public.invites (org_id, email, display_name, role, token_hash, expires_at)
  values (org.id, lower(trim(p_email)), trim(p_display_name), 'admin', p_token_hash, now() + interval '72 hours')
  returning * into inv;
  insert into public.audit_events (org_id, action, target_type, target_id, details)
  values (org.id, 'invite.bootstrap_admin', 'invite', inv.id, jsonb_build_object('email', inv.email));
  return inv;
end $$;

revoke all on function public.create_invite(text, text, public.app_role, uuid, text, int) from public, anon;
revoke all on function public.revoke_invite(uuid) from public, anon;
revoke all on function public.set_member_active(uuid, boolean) from public, anon;
revoke all on function public.set_member_role(uuid, public.app_role) from public, anon;
revoke all on function public.set_member_cohort(uuid, uuid) from public, anon;
revoke all on function public.claim_invite(text, uuid) from public, anon, authenticated;
revoke all on function public.bootstrap_org(text, text, text, text) from public, anon, authenticated;

grant execute on function public.create_invite(text, text, public.app_role, uuid, text, int) to authenticated;
grant execute on function public.revoke_invite(uuid) to authenticated;
grant execute on function public.set_member_active(uuid, boolean) to authenticated;
grant execute on function public.set_member_role(uuid, public.app_role) to authenticated;
grant execute on function public.set_member_cohort(uuid, uuid) to authenticated;
grant execute on function public.claim_invite(text, uuid) to service_role;
grant execute on function public.bootstrap_org(text, text, text, text) to service_role;

-- Functions created after the earlier revoke: keep the private schema closed.
revoke all on all functions in schema private from public;
grant execute on function private.my_membership(), private.is_member(uuid), private.is_admin(uuid)
  to authenticated, service_role;
