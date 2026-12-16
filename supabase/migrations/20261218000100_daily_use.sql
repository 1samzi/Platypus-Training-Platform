-- Milestone 4: library, daily cards, verse preference and in-app reminders.
-- Nothing here feeds completion, progress or clearance (spec: optional resources and
-- verses never change training results).

create type public.resource_format as enum ('book', 'video', 'link', 'script', 'guide');
create type public.content_audience as enum ('everyone', 'sales', 'tech');
create type public.resource_rights as enum ('pending', 'owned', 'licensed', 'link_only');
create type public.content_status as enum ('draft', 'published', 'archived');
create type public.verse_permission as enum ('none', 'pending', 'granted');
create type public.notification_kind as enum
  ('assigned', 'due_soon', 'overdue', 'review_approved', 'review_changes', 'cleared');

-- ---------------------------------------------------------------------------
-- Library
-- ---------------------------------------------------------------------------

create table public.library_shelves (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations (id) on delete cascade,
  name       text not null check (length(trim(name)) between 1 and 60),
  position   int not null default 0,
  created_at timestamptz not null default now(),
  unique (org_id, id),
  unique (org_id, name)
);

create table public.resources (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null,
  shelf_id    uuid not null,
  format      public.resource_format not null,
  title       text not null check (length(trim(title)) between 1 and 160),
  -- Author for books, speaker for videos.
  author      text not null default '' check (length(author) <= 120),
  url         text check (url is null or (url ~ '^https://[^[:space:]]+$' and length(url) <= 2000)),
  -- Original takeaway written by the company (never copied text).
  takeaway    text not null default '' check (length(takeaway) <= 2000),
  exercise    text not null default '' check (length(exercise) <= 500),
  purpose     text not null default '' check (length(purpose) <= 500),
  next_action text not null default '' check (length(next_action) <= 300),
  minutes     int check (minutes is null or minutes between 1 and 600),
  audience    public.content_audience not null default 'everyone',
  rights      public.resource_rights not null default 'pending',
  source      text not null default '' check (length(source) <= 300),
  status      public.content_status not null default 'draft',
  seed_code   text check (seed_code is null or seed_code ~ '^[A-Za-z0-9_-]{1,40}$'),
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (org_id, id),
  -- Spec: validate rights before anything reaches learners.
  constraint resources_rights_before_publish check (status <> 'published' or rights <> 'pending'),
  -- Embedded video is limited to the allowed providers.
  constraint resources_video_url check (format <> 'video' or url is null or private.is_allowed_video(url)),
  foreign key (org_id, shelf_id) references public.library_shelves (org_id, id) on delete restrict
);
create unique index resources_seed_code on public.resources (org_id, seed_code) where seed_code is not null;
create index resources_org_status on public.resources (org_id, status);

create table public.bookmarks (
  org_id        uuid not null,
  membership_id uuid not null,
  resource_id   uuid not null,
  created_at    timestamptz not null default now(),
  primary key (membership_id, resource_id),
  foreign key (org_id, membership_id) references public.memberships (org_id, id) on delete cascade,
  foreign key (org_id, resource_id) references public.resources (org_id, id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- Daily cards and the private verse preference
-- ---------------------------------------------------------------------------

create table public.daily_entries (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references public.organizations (id) on delete cascade,
  -- A dated card (local_date set) overrides the rotation on that calendar day.
  local_date       date,
  position         int not null default 0,
  theme            text not null default '' check (length(theme) <= 60),
  quote            text not null check (length(trim(quote)) between 1 and 300),
  action           text not null default '' check (length(action) <= 300),
  verse_reference  text not null default '' check (length(verse_reference) <= 80),
  verse_text       text not null default '' check (length(verse_text) <= 1000),
  translation      text not null default '' check (length(translation) <= 40),
  verse_source     text not null default '' check (length(verse_source) <= 300),
  verse_permission public.verse_permission not null default 'none',
  audience         public.content_audience not null default 'everyone',
  status           public.content_status not null default 'draft',
  seed_code        text check (seed_code is null or seed_code ~ '^[A-Za-z0-9_-]{1,40}$'),
  created_by       uuid references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (org_id, id),
  -- Verse text must say which translation it is.
  constraint daily_text_needs_translation check (verse_text = '' or translation <> ''),
  constraint daily_text_needs_reference check (verse_text = '' or verse_reference <> '')
);
create unique index daily_entries_seed_code on public.daily_entries (org_id, seed_code) where seed_code is not null;
create unique index daily_entries_one_per_day on public.daily_entries (org_id, local_date, audience)
  where local_date is not null and status = 'published';

create table public.member_preferences (
  membership_id uuid primary key,
  org_id        uuid not null,
  show_verse    boolean not null default true,
  updated_at    timestamptz not null default now(),
  foreign key (org_id, membership_id) references public.memberships (org_id, id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- In-app notifications
-- ---------------------------------------------------------------------------

create table public.notifications (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null,
  membership_id uuid not null,
  kind          public.notification_kind not null,
  title         text not null check (length(title) between 1 and 200),
  body          text not null default '' check (length(body) <= 500),
  link          text not null default '/' check (link ~ '^/[A-Za-z0-9/_?=&-]*$'),
  dedupe_key    text not null check (length(dedupe_key) between 1 and 200),
  created_at    timestamptz not null default now(),
  read_at       timestamptz,
  unique (membership_id, dedupe_key),
  foreign key (org_id, membership_id) references public.memberships (org_id, id) on delete cascade
);
create index notifications_unread on public.notifications (membership_id, created_at desc) where read_at is null;

-- ---------------------------------------------------------------------------
-- Triggers: timestamps and audit
-- ---------------------------------------------------------------------------

create trigger resources_touch before update on public.resources
  for each row execute function private.touch_updated_at();
create trigger daily_entries_touch before update on public.daily_entries
  for each row execute function private.touch_updated_at();
create trigger member_preferences_touch before update on public.member_preferences
  for each row execute function private.touch_updated_at();

create function private.audit_content() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  rec record;
  kind text := case tg_table_name when 'resources' then 'resource' when 'daily_entries' then 'daily' else 'shelf' end;
begin
  if tg_op = 'DELETE' then rec := old; else rec := new; end if;
  perform private.audit(rec.org_id, kind || '.' || lower(tg_op), kind, rec.id,
    case when tg_op = 'DELETE' then '{}'::jsonb
         else jsonb_build_object('status', to_jsonb(new) ->> 'status') end);
  return null;
end $$;

create trigger resources_audit after insert or update or delete on public.resources
  for each row execute function private.audit_content();
create trigger daily_entries_audit after insert or update or delete on public.daily_entries
  for each row execute function private.audit_content();
create trigger library_shelves_audit after insert or update or delete on public.library_shelves
  for each row execute function private.audit_content();

-- Default shelves from the spec, for every organization (existing and new).
create function private.default_shelves(p_org uuid) returns void
language sql security definer set search_path = ''
as $$
  insert into public.library_shelves (org_id, name, position)
  select p_org, s.name, s.pos
  from (values ('Sales books', 0), ('Self-development', 1), ('Demonstrations', 2),
               ('Motivation', 3), ('Scripts', 4), ('Field guides', 5)) as s(name, pos)
  on conflict (org_id, name) do nothing
$$;

create function private.org_default_shelves() returns trigger
language plpgsql security definer set search_path = ''
as $$ begin perform private.default_shelves(new.id); return null; end $$;

create trigger organizations_default_shelves after insert on public.organizations
  for each row execute function private.org_default_shelves();

select private.default_shelves(id) from public.organizations;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.library_shelves    enable row level security;
alter table public.resources          enable row level security;
alter table public.bookmarks          enable row level security;
alter table public.daily_entries      enable row level security;
alter table public.member_preferences enable row level security;
alter table public.notifications      enable row level security;

revoke all on public.library_shelves, public.resources, public.bookmarks, public.daily_entries,
              public.member_preferences, public.notifications
  from anon, authenticated;

grant select, insert, update, delete on public.library_shelves, public.resources, public.daily_entries to authenticated;
grant select, insert, delete on public.bookmarks to authenticated;
grant select, insert, update on public.member_preferences to authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

-- A learner's role, for audience checks.
create function private.my_role() returns public.app_role
language sql stable security definer set search_path = ''
as $$ select m.role from public.memberships m where m.user_id = auth.uid() and m.active $$;

create function private.audience_fits(p_audience public.content_audience, p_role public.app_role) returns boolean
language sql immutable set search_path = ''
as $$ select p_audience = 'everyone' or p_audience::text = p_role::text $$;

create policy shelf_read on public.library_shelves for select to authenticated
  using (private.is_member(org_id));
create policy shelf_admin on public.library_shelves for all to authenticated
  using (private.is_admin(org_id)) with check (private.is_admin(org_id));

create policy resource_read on public.resources for select to authenticated
  using (
    private.is_admin(org_id)
    or (status = 'published' and private.is_member(org_id) and private.audience_fits(audience, private.my_role()))
  );
create policy resource_admin on public.resources for all to authenticated
  using (private.is_admin(org_id)) with check (private.is_admin(org_id));

-- Saved items are private to their owner (admins included).
create policy bookmark_owner on public.bookmarks for all to authenticated
  using (membership_id = private.my_membership_id())
  with check (
    membership_id = private.my_membership_id()
    and org_id = (select (private.my_membership()).org_id)
    -- Only resources the learner can see (RLS applies inside this subquery).
    and exists (select 1 from public.resources r where r.id = resource_id)
  );

-- Learners read cards through daily_card(); only admins read the table.
create policy daily_admin on public.daily_entries for all to authenticated
  using (private.is_admin(org_id)) with check (private.is_admin(org_id));

-- The verse preference is private: admins cannot read it.
create policy preference_owner on public.member_preferences for all to authenticated
  using (membership_id = private.my_membership_id())
  with check (
    membership_id = private.my_membership_id()
    and org_id = (select (private.my_membership()).org_id)
  );

create policy notification_owner_read on public.notifications for select to authenticated
  using (membership_id = private.my_membership_id());
create policy notification_owner_mark on public.notifications for update to authenticated
  using (membership_id = private.my_membership_id())
  with check (membership_id = private.my_membership_id());

-- ---------------------------------------------------------------------------
-- Daily card selection
-- ---------------------------------------------------------------------------

-- Organization-local calendar date (America/Edmonton by default).
create function private.local_date(p_org uuid, p_at timestamptz) returns date
language sql stable security definer set search_path = ''
as $$
  select (coalesce(p_at, now()) at time zone o.timezone)::date
  from public.organizations o where o.id = p_org
$$;

-- A dated card for the day wins (role-specific before "everyone"); otherwise the
-- published rotation for that audience, stepped once per local calendar day.
create function private.pick_daily(p_org uuid, p_role public.app_role, p_date date)
returns public.daily_entries
language plpgsql stable security definer set search_path = ''
as $$
declare
  d public.daily_entries;
  n int;
begin
  select * into d from public.daily_entries
  where org_id = p_org and status = 'published' and local_date = p_date
    and private.audience_fits(audience, p_role)
  order by (audience = 'everyone'), id
  limit 1;
  if d.id is not null then return d; end if;

  select count(*) into n from public.daily_entries
  where org_id = p_org and status = 'published' and local_date is null
    and private.audience_fits(audience, p_role);
  if n = 0 then return null; end if;

  select * into d from public.daily_entries
  where org_id = p_org and status = 'published' and local_date is null
    and private.audience_fits(audience, p_role)
  order by position, created_at, id
  offset ((p_date - date '2000-01-01') % n)
  limit 1;
  return d;
end $$;

create function private.daily_json(d public.daily_entries, p_show_verse boolean, p_date date) returns jsonb
language sql immutable set search_path = ''
as $$
  select case when d.id is null then null else jsonb_build_object(
    'date', p_date,
    'theme', d.theme,
    'quote', d.quote,
    'action', d.action,
    'show_verse', p_show_verse,
    'verse_reference', case when p_show_verse and d.verse_reference <> '' then d.verse_reference end,
    -- Licensed text only once permission is confirmed; otherwise reference only.
    'verse_text', case when p_show_verse and d.verse_permission = 'granted' and d.verse_text <> '' then d.verse_text end,
    'translation', case when p_show_verse and d.verse_permission = 'granted' and d.verse_text <> '' then d.translation end
  ) end
$$;

-- The caller's card for today (or for p_at, used by tests and previews).
create function public.daily_card(p_at timestamptz default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  m public.memberships := private.my_membership();
  day date;
  show boolean;
begin
  if m.id is null or m.role = 'admin' then return null; end if;
  day := private.local_date(m.org_id, p_at);
  select coalesce((select p.show_verse from public.member_preferences p where p.membership_id = m.id), true)
    into show;
  return private.daily_json(private.pick_daily(m.org_id, m.role, day), show, day);
end $$;

-- Admin preview of what a role sees on a date.
create function public.daily_preview(p_org uuid, p_role public.app_role, p_date date) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_admin(p_org);
  if p_role = 'admin' then
    raise exception 'preview a learner role' using errcode = '22023', hint = 'invalid_role';
  end if;
  return private.daily_json(private.pick_daily(p_org, p_role, coalesce(p_date, private.local_date(p_org, null))), true,
                            coalesce(p_date, private.local_date(p_org, null)));
end $$;

create function public.set_show_verse(p_show boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare m public.memberships := private.my_membership();
begin
  if m.id is null then
    raise exception 'not a member' using errcode = '42501', hint = 'forbidden';
  end if;
  insert into public.member_preferences (membership_id, org_id, show_verse)
  values (m.id, m.org_id, coalesce(p_show, true))
  on conflict (membership_id) do update set show_verse = excluded.show_verse;
end $$;

-- ---------------------------------------------------------------------------
-- Reminders: generated from current state, each exactly once (dedupe key).
-- Called when a learner opens the app, so no scheduler is needed for in-app
-- delivery: assignment, one day before due, after the deadline, review decisions
-- and clearance.
-- ---------------------------------------------------------------------------

create function private.due_label(p_org uuid, p_due timestamptz) returns text
language sql stable security definer set search_path = ''
as $$
  select to_char(p_due at time zone o.timezone, 'FMMon FMDD, YYYY')
  from public.organizations o where o.id = p_org
$$;

create function public.sync_notifications() returns int
language plpgsql security definer set search_path = ''
as $$
declare
  m public.memberships := private.my_membership();
  t timestamptz := now();
  unread int;
begin
  if m.id is null or m.role = 'admin' then return 0; end if;

  -- Units a learner is reminded about: each path, plus courses assigned on their own.
  create temporary table if not exists pg_temp.units (
    unit text, id uuid, title text, due_at timestamptz, completed_at timestamptz, assigned_at timestamptz
  ) on commit drop;
  truncate pg_temp.units;
  insert into pg_temp.units
  select 'path', pe.id, p.title, pe.due_at, pe.completed_at, pe.assigned_at
  from public.path_enrollments pe join public.paths p on p.id = pe.path_id
  where pe.membership_id = m.id;
  insert into pg_temp.units
  select 'course', e.id, c.title, e.due_at, e.completed_at, e.assigned_at
  from public.enrollments e join public.courses c on c.id = e.course_id
  where e.membership_id = m.id
    and not exists (select 1 from public.path_enrollment_items pei where pei.enrollment_id = e.id);

  insert into public.notifications (org_id, membership_id, kind, title, body, link, dedupe_key, created_at)
  select m.org_id, m.id, 'assigned', 'New training: ' || u.title,
         case when u.due_at is null then 'Open Training to start.'
              else 'Due ' || private.due_label(m.org_id, u.due_at) || '.' end,
         '/training', 'assigned:' || u.unit || ':' || u.id, least(t, greatest(u.assigned_at, t - interval '30 days'))
  from pg_temp.units u
  where u.completed_at is null
  on conflict (membership_id, dedupe_key) do nothing;

  insert into public.notifications (org_id, membership_id, kind, title, body, link, dedupe_key, created_at)
  select m.org_id, m.id, 'due_soon', u.title || ' is due tomorrow',
         'Due ' || private.due_label(m.org_id, u.due_at) || '. Finish the remaining lessons to stay on track.',
         '/training', 'due_soon:' || u.unit || ':' || u.id || ':' || extract(epoch from u.due_at)::bigint, t
  from pg_temp.units u
  where u.completed_at is null and u.due_at is not null
    and t >= u.due_at - interval '1 day' and t < u.due_at
  on conflict (membership_id, dedupe_key) do nothing;

  insert into public.notifications (org_id, membership_id, kind, title, body, link, dedupe_key, created_at)
  select m.org_id, m.id, 'overdue', u.title || ' is overdue',
         'It was due ' || private.due_label(m.org_id, u.due_at) || '. Pick up where you left off.',
         '/training', 'overdue:' || u.unit || ':' || u.id || ':' || extract(epoch from u.due_at)::bigint, t
  from pg_temp.units u
  where u.completed_at is null and u.due_at is not null and t >= u.due_at
  on conflict (membership_id, dedupe_key) do nothing;

  insert into public.notifications (org_id, membership_id, kind, title, body, link, dedupe_key, created_at)
  select m.org_id, m.id,
         case when r.decision = 'approved' then 'review_approved' else 'review_changes' end::public.notification_kind,
         case when r.decision = 'approved' then 'Sign-off approved: ' else 'Changes requested: ' end || l.title,
         case when r.decision = 'approved' then 'Your practical was approved.'
              else 'Read the feedback and submit again.' end,
         '/lesson/' || ev.requirement_id, 'review:' || r.id, r.reviewed_at
  from public.reviews r
  join public.evidence ev on ev.id = r.evidence_id
  join public.requirements q on q.id = ev.requirement_id
  join public.lessons l on l.id = q.lesson_id
  where ev.membership_id = m.id
  on conflict (membership_id, dedupe_key) do nothing;

  insert into public.notifications (org_id, membership_id, kind, title, body, link, dedupe_key, created_at)
  select m.org_id, m.id, 'cleared', 'Field ready: ' || p.title,
         'You are cleared for the field. Nice work.', '/progress', 'cleared:' || c.id, c.granted_at
  from public.clearances c
  join public.path_enrollments pe on pe.id = c.path_enrollment_id
  join public.paths p on p.id = pe.path_id
  where c.membership_id = m.id and c.revoked_at is null
  on conflict (membership_id, dedupe_key) do nothing;

  select count(*) into unread from public.notifications where membership_id = m.id and read_at is null;
  return unread;
end $$;

create function public.mark_notifications_read(p_ids uuid[] default null) returns void
language sql security definer set search_path = ''
as $$
  update public.notifications set read_at = now()
  where membership_id = private.my_membership_id() and read_at is null
    and (p_ids is null or id = any (p_ids))
$$;

-- ---------------------------------------------------------------------------
-- Starter library and daily rotation (service role only): imported as drafts.
-- p_resources is resources.json: { daily: [...], books: [...], video_candidates: [...] }.
-- Never overwrites an edited row; re-running creates nothing new.
-- ---------------------------------------------------------------------------

create function public.import_starter_resources(p_org uuid, p_resources jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  x jsonb;
  i int := 0;
  created int := 0;
  shelf uuid;
  code text;
  n int;
begin
  if not exists (select 1 from public.organizations where id = p_org) then
    raise exception 'organization not found' using errcode = 'P0002', hint = 'not_found';
  end if;
  if jsonb_typeof(p_resources) <> 'object' then
    raise exception 'resources must be an object' using errcode = '22023', hint = 'invalid';
  end if;
  perform private.default_shelves(p_org);

  -- Validate everything before writing anything.
  for x in select * from jsonb_array_elements(coalesce(p_resources -> 'books', '[]')) loop
    if coalesce(x ->> 'title', '') = '' or coalesce(x ->> 'category', '') not in ('Sales', 'Development') then
      raise exception 'invalid book: %', x using errcode = '22023', hint = 'invalid';
    end if;
  end loop;
  for x in select * from jsonb_array_elements(coalesce(p_resources -> 'daily', '[]')) loop
    if coalesce(x ->> 'quote', '') = '' then
      raise exception 'invalid daily entry: %', x using errcode = '22023', hint = 'invalid';
    end if;
  end loop;
  for x in select * from jsonb_array_elements(coalesce(p_resources -> 'video_candidates', '[]')) loop
    if coalesce(x ->> 'topic', '') = '' or not private.is_allowed_video(coalesce(x ->> 'review_url', '')) then
      raise exception 'invalid video candidate: %', x using errcode = '22023', hint = 'invalid';
    end if;
  end loop;

  for x in select * from jsonb_array_elements(coalesce(p_resources -> 'books', '[]')) loop
    code := 'BOOK-' || left(regexp_replace(lower(x ->> 'title'), '[^a-z0-9]+', '-', 'g'), 35);
    select id into shelf from public.library_shelves
    where org_id = p_org and name = case x ->> 'category' when 'Sales' then 'Sales books' else 'Self-development' end;
    insert into public.resources (org_id, shelf_id, format, title, author, exercise, audience, rights, status, seed_code)
    values (p_org, shelf, 'book', x ->> 'title', coalesce(x ->> 'author', ''), coalesce(x ->> 'exercise', ''),
            case x ->> 'category' when 'Sales' then 'sales' else 'everyone' end::public.content_audience,
            'pending', 'draft', code)
    on conflict (org_id, seed_code) where seed_code is not null do nothing;
    get diagnostics n = row_count;
    created := created + n;
  end loop;

  select id into shelf from public.library_shelves where org_id = p_org and name = 'Demonstrations';
  for x in select * from jsonb_array_elements(coalesce(p_resources -> 'video_candidates', '[]')) loop
    code := 'VID-' || left(regexp_replace(coalesce(x ->> 'module', '') || '-' || lower(x ->> 'topic'), '[^A-Za-z0-9]+', '-', 'g'), 36);
    insert into public.resources (org_id, shelf_id, format, title, url, purpose, audience, rights, status, source, seed_code)
    values (p_org, shelf, 'video', x ->> 'topic', x ->> 'review_url',
            'Candidate for owner review' || coalesce(' (module ' || (x ->> 'module') || ')', '') || '.',
            'sales', 'pending', 'draft', 'Supplied for owner review', code)
    on conflict (org_id, seed_code) where seed_code is not null do nothing;
    get diagnostics n = row_count;
    created := created + n;
  end loop;

  for x in select * from jsonb_array_elements(coalesce(p_resources -> 'daily', '[]')) loop
    i := i + 1;
    insert into public.daily_entries (org_id, position, theme, quote, action, verse_reference, status, seed_code)
    values (p_org, i, coalesce(x ->> 'theme', ''), x ->> 'quote', coalesce(x ->> 'action', ''),
            coalesce(x ->> 'verse_reference', ''), 'draft', 'DAILY-' || i)
    on conflict (org_id, seed_code) where seed_code is not null do nothing;
    get diagnostics n = row_count;
    created := created + n;
  end loop;

  return jsonb_build_object('created', created);
end $$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on all functions in schema private from public;
grant execute on function private.my_membership(), private.is_member(uuid), private.is_admin(uuid),
  private.my_membership_id(), private.is_allowed_video(text), private.my_role(),
  private.audience_fits(public.content_audience, public.app_role)
  to authenticated, service_role;

do $$
declare f text;
begin
  foreach f in array array[
    'public.daily_card(timestamptz)',
    'public.daily_preview(uuid, public.app_role, date)',
    'public.set_show_verse(boolean)',
    'public.sync_notifications()',
    'public.mark_notifications_read(uuid[])'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

revoke all on function public.import_starter_resources(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.import_starter_resources(uuid, jsonb) to service_role;
