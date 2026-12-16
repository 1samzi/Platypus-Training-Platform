-- Platypus Academy · Milestone 3 · paths, prerequisites, practical reviews, clearance
--
-- Paths are admin-defined ordered lists of courses (DECISIONS.md D-011). Assigning a path creates
-- (or reuses) one course enrollment per item, so shared courses are assigned once. Prerequisites
-- lock courses until earlier ones are complete. Lessons may require an admin sign-off against a
-- rubric. Completing every required item of a clearing path issues exactly one clearance.

create type public.evidence_status as enum ('pending', 'approved', 'changes_requested');
create type public.review_decision as enum ('approved', 'changes_requested');

-- ---------------------------------------------------------------------------
-- Additions to Milestone 2 tables
-- ---------------------------------------------------------------------------

alter table public.lessons
  add column require_approval boolean not null default false,
  -- [{ "id": "<stable id>", "text": "..." }]
  add column rubric jsonb not null default '[]'::jsonb
    check (jsonb_typeof(rubric) = 'array' and jsonb_array_length(rubric) <= 20);

alter table public.requirements add column approved_at timestamptz;

-- Stable key for the optional starter-template import (re-running creates no duplicates).
alter table public.courses add column seed_code text check (seed_code is null or seed_code ~ '^[A-Za-z0-9_-]{1,32}$');
create unique index courses_seed_code on public.courses (org_id, seed_code) where seed_code is not null;

-- Optional courses in a path do not count toward progress.
alter table public.enrollments add column required boolean not null default true;

grant update (require_approval, rubric) on public.lessons to authenticated;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.paths (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete restrict,
  title       text not null check (length(trim(title)) between 1 and 120),
  seed_code   text check (seed_code is null or seed_code ~ '^[A-Za-z0-9_-]{1,32}$'),
  created_by  uuid references auth.users (id) on delete set null,
  archived_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (org_id, id)
);
create unique index paths_seed_code on public.paths (org_id, seed_code) where seed_code is not null;

create table public.path_versions (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null,
  path_id          uuid not null,
  number           int not null check (number > 0),
  status           public.version_status not null default 'draft',
  title            text not null check (length(trim(title)) between 1 and 120),
  description      text not null default '' check (length(description) <= 2000),
  grants_clearance boolean not null default true,
  published_at     timestamptz,
  published_by     uuid references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (path_id, number),
  unique (org_id, id),
  check ((status = 'draft') = (published_at is null)),
  foreign key (org_id, path_id) references public.paths (org_id, id) on delete cascade
);
create unique index path_versions_one_draft on public.path_versions (path_id) where status = 'draft';

create table public.path_items (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null,
  path_version_id   uuid not null,
  lineage_id        uuid not null default gen_random_uuid(),
  course_id         uuid not null,
  -- Pinned when the path version is published.
  course_version_id uuid,
  position          int not null default 0 check (position >= 0),
  required          boolean not null default true,
  created_at        timestamptz not null default now(),
  unique (path_version_id, course_id),
  unique (path_version_id, lineage_id),
  unique (org_id, id),
  foreign key (org_id, path_version_id) references public.path_versions (org_id, id) on delete cascade,
  foreign key (org_id, course_id) references public.courses (org_id, id) on delete restrict,
  foreign key (org_id, course_version_id) references public.course_versions (org_id, id) on delete restrict
);
create index path_items_version_idx on public.path_items (path_version_id, position);

create table public.path_item_prereqs (
  org_id           uuid not null,
  item_id          uuid not null,
  requires_item_id uuid not null,
  primary key (item_id, requires_item_id),
  check (item_id <> requires_item_id),
  foreign key (org_id, item_id) references public.path_items (org_id, id) on delete cascade,
  foreign key (org_id, requires_item_id) references public.path_items (org_id, id) on delete cascade
);

create table public.path_enrollments (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null,
  membership_id   uuid not null,
  path_id         uuid not null,
  path_version_id uuid not null,
  assigned_by     uuid references auth.users (id) on delete set null,
  assigned_at     timestamptz not null default now(),
  due_at          timestamptz,
  completed_at    timestamptz,
  unique (membership_id, path_id),
  unique (org_id, id),
  foreign key (org_id, membership_id) references public.memberships (org_id, id) on delete cascade,
  foreign key (org_id, path_id) references public.paths (org_id, id) on delete cascade,
  foreign key (org_id, path_version_id) references public.path_versions (org_id, id) on delete restrict
);

create table public.path_enrollment_items (
  org_id             uuid not null,
  path_enrollment_id uuid not null,
  path_item_id       uuid not null,
  enrollment_id      uuid not null,
  primary key (path_enrollment_id, path_item_id),
  foreign key (org_id, path_enrollment_id) references public.path_enrollments (org_id, id) on delete cascade,
  foreign key (org_id, path_item_id) references public.path_items (org_id, id) on delete restrict,
  foreign key (org_id, enrollment_id) references public.enrollments (org_id, id) on delete cascade
);
create index path_enrollment_items_enrollment_idx on public.path_enrollment_items (enrollment_id);

create table public.evidence (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null,
  requirement_id uuid not null,
  membership_id  uuid not null,
  revision       int not null check (revision > 0),
  body           text not null check (length(trim(body)) between 1 and 10000),
  status         public.evidence_status not null default 'pending',
  request_key    uuid not null,
  submitted_at   timestamptz not null default now(),
  unique (requirement_id, revision),
  unique (requirement_id, request_key),
  unique (org_id, id),
  foreign key (org_id, requirement_id) references public.requirements (org_id, id) on delete cascade,
  foreign key (org_id, membership_id) references public.memberships (org_id, id) on delete cascade
);
create index evidence_pending_idx on public.evidence (org_id, submitted_at) where status = 'pending';

create table public.reviews (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null,
  evidence_id uuid not null unique,  -- one final decision per revision
  reviewer_id uuid references auth.users (id) on delete set null,
  checks      jsonb not null default '{}'::jsonb check (jsonb_typeof(checks) = 'object'),
  decision    public.review_decision not null,
  comments    text not null default '' check (length(comments) <= 5000),
  reviewed_at timestamptz not null default now(),
  foreign key (org_id, evidence_id) references public.evidence (org_id, id) on delete cascade
);

create table public.clearances (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null,
  path_enrollment_id uuid not null,
  membership_id      uuid not null,
  granted_at         timestamptz not null default now(),
  granted_by         uuid references auth.users (id) on delete set null,
  revoked_at         timestamptz,
  revoked_by         uuid references auth.users (id) on delete set null,
  revoke_reason      text check (revoke_reason is null or length(trim(revoke_reason)) between 1 and 1000),
  check ((revoked_at is null) = (revoke_reason is null)),
  foreign key (org_id, path_enrollment_id) references public.path_enrollments (org_id, id) on delete cascade,
  foreign key (org_id, membership_id) references public.memberships (org_id, id) on delete cascade
);
create unique index clearances_one_active on public.clearances (path_enrollment_id) where revoked_at is null;

-- ---------------------------------------------------------------------------
-- Integrity
-- ---------------------------------------------------------------------------

create trigger paths_touch before update on public.paths for each row execute function private.touch_updated_at();
create trigger path_versions_touch before update on public.path_versions for each row execute function private.touch_updated_at();

create function private.path_version_guard() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and old.status <> 'draft' then
    if not (old.status = 'published' and new.status = 'retired'
            and new.title = old.title and new.description = old.description
            and new.grants_clearance = old.grants_clearance and new.number = old.number) then
      raise exception 'published path versions are read-only' using errcode = '42501', hint = 'version_frozen';
    end if;
  end if;
  if tg_op = 'DELETE' and old.status <> 'draft' then
    raise exception 'published path versions cannot be deleted' using errcode = '42501', hint = 'version_frozen';
  end if;
  return coalesce(new, old);
end $$;
create trigger path_versions_guard before update or delete on public.path_versions
  for each row execute function private.path_version_guard();

create function private.path_content_guard() returns trigger
language plpgsql set search_path = ''
as $$
declare v_status public.version_status;
begin
  if tg_table_name = 'path_items' then
    select status into v_status from public.path_versions where id = coalesce(new.path_version_id, old.path_version_id);
  else
    select pv.status into v_status
      from public.path_items i join public.path_versions pv on pv.id = i.path_version_id
     where i.id = coalesce(new.item_id, old.item_id);
  end if;
  if v_status is not null and v_status <> 'draft' then
    raise exception 'published path content is read-only' using errcode = '42501', hint = 'version_frozen';
  end if;
  return coalesce(new, old);
end $$;
create trigger path_items_guard before insert or update or delete on public.path_items
  for each row execute function private.path_content_guard();
create trigger path_item_prereqs_guard before insert or update or delete on public.path_item_prereqs
  for each row execute function private.path_content_guard();

create trigger reviews_immutable before update or delete on public.reviews
  for each row execute function private.audit_immutable();

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create function private.enrolled_in_path_version(p_version uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.path_enrollments pe
    where pe.path_version_id = p_version and pe.membership_id = private.my_membership_id()
  )
$$;

-- A course enrollment that belongs to paths is locked unless, in at least one of those paths,
-- every prerequisite course is complete. Directly assigned courses are never locked.
create function private.enrollment_locked(p_enrollment uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.path_enrollment_items where enrollment_id = p_enrollment)
     and not exists (
       select 1 from public.path_enrollment_items pei
       where pei.enrollment_id = p_enrollment
         and not exists (
           select 1
           from public.path_item_prereqs pr
           join public.path_enrollment_items pei2
             on pei2.path_enrollment_id = pei.path_enrollment_id and pei2.path_item_id = pr.requires_item_id
           join public.enrollments e2 on e2.id = pei2.enrollment_id
           where pr.item_id = pei.path_item_id and e2.completed_at is null
         )
     )
$$;

-- Would adding these prerequisites to the item create a cycle?
create function private.prereq_cycle(p_item uuid, p_requires uuid[]) returns boolean
language sql stable security definer set search_path = ''
as $$
  with recursive reach(id) as (
    select unnest(p_requires)
    union
    select pr.requires_item_id from public.path_item_prereqs pr join reach on pr.item_id = reach.id
    where pr.item_id <> p_item
  )
  select exists (select 1 from reach where id = p_item)
$$;

-- Creates (or reuses) a learner's course enrollment with one requirement per lesson.
create function private.ensure_enrollment(
  p_org uuid, p_membership uuid, p_course uuid, p_version uuid, p_due timestamptz, p_required boolean
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare e public.enrollments;
begin
  select * into e from public.enrollments where membership_id = p_membership and course_id = p_course;
  if e.id is not null then
    update public.enrollments set
      required = e.required or p_required,
      due_at = case when e.due_at is null then p_due when p_due is null then e.due_at else least(e.due_at, p_due) end
    where id = e.id;
    return e.id;
  end if;
  insert into public.enrollments (org_id, membership_id, course_id, course_version_id, assigned_by, due_at, required)
  values (p_org, p_membership, p_course, p_version, auth.uid(), p_due, p_required)
  returning id into e.id;
  insert into public.requirements (org_id, enrollment_id, lesson_id, position, required)
  select p_org, e.id, l.id, row_number() over (order by l.position, l.id) - 1, l.required
  from public.lessons l where l.course_version_id = p_version;
  return e.id;
end $$;

-- Marks a path enrollment complete and issues clearance exactly once.
create function private.recompute_path_enrollment(p_path_enrollment uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  pe public.path_enrollments;
  pv public.path_versions;
begin
  select * into pe from public.path_enrollments where id = p_path_enrollment for update;
  if pe.id is null or pe.completed_at is not null then return; end if;
  if exists (
    select 1 from public.path_enrollment_items pei
    join public.path_items pi on pi.id = pei.path_item_id
    join public.enrollments e on e.id = pei.enrollment_id
    where pei.path_enrollment_id = pe.id and pi.required and e.completed_at is null
  ) then return; end if;
  update public.path_enrollments set completed_at = now() where id = pe.id;
  select * into pv from public.path_versions where id = pe.path_version_id;
  if pv.grants_clearance and not exists (
    select 1 from public.clearances where path_enrollment_id = pe.id and revoked_at is null
  ) then
    insert into public.clearances (org_id, path_enrollment_id, membership_id, granted_by)
    values (pe.org_id, pe.id, pe.membership_id, auth.uid());
    perform private.audit(pe.org_id, 'clearance.grant', 'path_enrollment', pe.id, jsonb_build_object('path', pv.title));
  end if;
end $$;

create function private.recompute_paths(p_enrollment uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare pe uuid;
begin
  for pe in select distinct path_enrollment_id from public.path_enrollment_items where enrollment_id = p_enrollment loop
    perform private.recompute_path_enrollment(pe);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Milestone 2 functions updated for approvals and locks
-- ---------------------------------------------------------------------------

create or replace function private.recompute(p_requirement_id uuid) returns public.requirements
language plpgsql security definer set search_path = ''
as $$
declare
  r public.requirements;
  l public.lessons;
  has_quiz boolean;
begin
  select * into r from public.requirements where id = p_requirement_id;
  if r.completed_at is null then
    select * into l from public.lessons where id = r.lesson_id;
    has_quiz := exists (select 1 from public.questions where lesson_id = l.id);
    if (not l.require_ack or r.acknowledged_at is not null)
       and (not l.require_practice or r.practice_done_at is not null)
       and (not has_quiz or r.quiz_passed_at is not null)
       and (not l.require_approval or r.approved_at is not null)
       and (l.require_ack or l.require_practice or has_quiz or l.require_approval) then
      update public.requirements set completed_at = now() where id = r.id returning * into r;
    end if;
  end if;
  if r.completed_at is not null and not exists (
    select 1 from public.requirements x
    where x.enrollment_id = r.enrollment_id and x.required and x.completed_at is null
  ) then
    update public.enrollments set completed_at = now() where id = r.enrollment_id and completed_at is null;
    perform private.recompute_paths(r.enrollment_id);
  end if;
  return r;
end $$;

create or replace function private.my_requirement(p_requirement_id uuid) returns public.requirements
language plpgsql security definer set search_path = ''
as $$
declare r public.requirements;
begin
  select r2.* into r
  from public.requirements r2 join public.enrollments e on e.id = r2.enrollment_id
  where r2.id = p_requirement_id and e.membership_id = private.my_membership_id()
  for update of r2;
  if r.id is null then
    raise exception 'not found' using errcode = 'P0002', hint = 'not_found';
  end if;
  if private.enrollment_locked(r.enrollment_id) then
    raise exception 'finish the earlier courses first' using errcode = '55000', hint = 'locked';
  end if;
  return r;
end $$;

create or replace function public.save_lesson(p_lesson_id uuid, p_fields jsonb, p_questions jsonb, p_expected_updated_at timestamptz)
returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare
  l public.lessons;
  q jsonb;
  i int := 0;
  new_q uuid;
  ids text[];
  v_rubric jsonb := coalesce(p_fields -> 'rubric', '[]'::jsonb);
  result timestamptz;
begin
  select * into l from public.lessons where id = p_lesson_id for update;
  if l.id is null then raise exception 'not found' using errcode = 'P0002', hint = 'not_found'; end if;
  perform private.require_draft_admin(l.course_version_id);
  if date_trunc('milliseconds', l.updated_at) <> date_trunc('milliseconds', p_expected_updated_at) then
    raise exception 'lesson changed elsewhere' using errcode = '40001', hint = 'stale';
  end if;
  if jsonb_typeof(p_questions) <> 'array' or jsonb_array_length(p_questions) > 20 then
    raise exception 'invalid questions' using errcode = '22023', hint = 'invalid_questions';
  end if;
  if jsonb_typeof(v_rubric) <> 'array' or jsonb_array_length(v_rubric) > 20
     or exists (select 1 from jsonb_array_elements(v_rubric) x where length(trim(coalesce(x ->> 'id', ''))) = 0 or length(trim(coalesce(x ->> 'text', ''))) = 0)
     or (select count(distinct x ->> 'id') from jsonb_array_elements(v_rubric) x) <> jsonb_array_length(v_rubric) then
    raise exception 'invalid rubric' using errcode = '22023', hint = 'invalid_rubric';
  end if;

  update public.lessons set
    title            = trim(p_fields ->> 'title'),
    objective        = coalesce(p_fields ->> 'objective', ''),
    minutes          = (p_fields ->> 'minutes')::int,
    body             = coalesce(p_fields ->> 'body', ''),
    video_url        = nullif(trim(coalesce(p_fields ->> 'video_url', '')), ''),
    require_ack      = coalesce((p_fields ->> 'require_ack')::boolean, true),
    practice_prompt  = coalesce(p_fields ->> 'practice_prompt', ''),
    require_practice = coalesce((p_fields ->> 'require_practice')::boolean, false),
    required         = coalesce((p_fields ->> 'required')::boolean, true),
    require_approval = coalesce((p_fields ->> 'require_approval')::boolean, false),
    rubric           = (select coalesce(jsonb_agg(jsonb_build_object('id', x ->> 'id', 'text', trim(x ->> 'text'))), '[]'::jsonb) from jsonb_array_elements(v_rubric) x),
    updated_at       = clock_timestamp()
  where id = l.id
  returning updated_at into result;

  delete from public.questions where lesson_id = l.id;
  for q in select * from jsonb_array_elements(p_questions) loop
    select array_agg(o ->> 'id') into ids from jsonb_array_elements(q -> 'options') o;
    if (q ->> 'correct_option_id') is null or not ((q ->> 'correct_option_id') = any (ids))
       or (select count(distinct x) from unnest(ids) x) <> coalesce(array_length(ids, 1), 0) then
      raise exception 'each question needs unique options and one correct answer' using errcode = '22023', hint = 'invalid_questions';
    end if;
    insert into public.questions (org_id, lesson_id, position, prompt, options, points)
    values (l.org_id, l.id, i, trim(q ->> 'prompt'), q -> 'options', coalesce((q ->> 'points')::int, 1))
    returning id into new_q;
    insert into public.question_keys (question_id, org_id, correct_option_id, explanation)
    values (new_q, l.org_id, q ->> 'correct_option_id', coalesce(q ->> 'explanation', ''));
    i := i + 1;
  end loop;
  return result;
end $$;

create or replace function public.start_draft(p_course_id uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  c public.courses;
  src public.course_versions;
  draft uuid;
  l record;
  new_lesson uuid;
  q record;
  new_q uuid;
begin
  select * into c from public.courses where id = p_course_id;
  if c.id is null or not private.is_admin(c.org_id) then
    raise exception 'not found' using errcode = 'P0002', hint = 'not_found';
  end if;
  select id into draft from public.course_versions where course_id = c.id and status = 'draft';
  if draft is not null then return draft; end if;

  select * into src from public.course_versions where course_id = c.id order by number desc limit 1;
  insert into public.course_versions (org_id, course_id, number, title, description, pass_mark)
  values (c.org_id, c.id, src.number + 1, src.title, src.description, src.pass_mark)
  returning id into draft;

  for l in select * from public.lessons where course_version_id = src.id order by position loop
    insert into public.lessons (org_id, course_version_id, lineage_id, position, title, objective, minutes, body,
                                video_url, require_ack, practice_prompt, require_practice, required, require_approval, rubric)
    values (l.org_id, draft, l.lineage_id, l.position, l.title, l.objective, l.minutes, l.body,
            l.video_url, l.require_ack, l.practice_prompt, l.require_practice, l.required, l.require_approval, l.rubric)
    returning id into new_lesson;
    for q in
      select qq.*, k.correct_option_id, k.explanation
      from public.questions qq left join public.question_keys k on k.question_id = qq.id
      where qq.lesson_id = l.id order by qq.position
    loop
      insert into public.questions (org_id, lesson_id, position, prompt, options, points)
      values (q.org_id, new_lesson, q.position, q.prompt, q.options, q.points)
      returning id into new_q;
      if q.correct_option_id is not null then
        insert into public.question_keys (question_id, org_id, correct_option_id, explanation)
        values (new_q, q.org_id, q.correct_option_id, q.explanation);
      end if;
    end loop;
  end loop;

  perform private.audit(c.org_id, 'course.draft', 'course', c.id, jsonb_build_object('version', src.number + 1));
  return draft;
end $$;

create or replace function public.version_problems(p_version_id uuid) returns setof text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v public.course_versions;
  l record;
begin
  select * into v from public.course_versions where id = p_version_id;
  if v.id is null or not private.is_admin(v.org_id) then
    raise exception 'not found' using errcode = 'P0002', hint = 'not_found';
  end if;
  if not exists (select 1 from public.lessons where course_version_id = v.id) then
    return next 'Add at least one lesson.';
  end if;
  for l in
    select ls.*, (select count(*) from public.questions q where q.lesson_id = ls.id) as qcount
    from public.lessons ls where ls.course_version_id = v.id order by ls.position
  loop
    if l.required and not l.require_ack and not l.require_practice and not l.require_approval and l.qcount = 0 then
      return next format('“%s” is required but has nothing to complete. Turn on the reading acknowledgement, a practice, a sign-off, or add a quiz.', l.title);
    end if;
    if length(trim(l.body)) = 0 and l.video_url is null then
      return next format('“%s” needs reading text or a video.', l.title);
    end if;
    if exists (
      select 1 from public.questions q left join public.question_keys k on k.question_id = q.id
      where q.lesson_id = l.id and (k.question_id is null
        or not exists (select 1 from jsonb_array_elements(q.options) o where o ->> 'id' = k.correct_option_id))
    ) then
      return next format('A quiz question in “%s” has no correct answer.', l.title);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.paths                 enable row level security;
alter table public.path_versions         enable row level security;
alter table public.path_items            enable row level security;
alter table public.path_item_prereqs     enable row level security;
alter table public.path_enrollments      enable row level security;
alter table public.path_enrollment_items enable row level security;
alter table public.evidence              enable row level security;
alter table public.reviews               enable row level security;
alter table public.clearances            enable row level security;

revoke all on public.paths, public.path_versions, public.path_items, public.path_item_prereqs, public.path_enrollments,
              public.path_enrollment_items, public.evidence, public.reviews, public.clearances
  from anon, authenticated;
grant select on public.paths, public.path_versions, public.path_items, public.path_item_prereqs, public.path_enrollments,
                public.path_enrollment_items, public.evidence, public.reviews, public.clearances
  to authenticated;
grant update (title) on public.paths to authenticated;
grant update (title, description, grants_clearance) on public.path_versions to authenticated;

create policy path_read on public.paths for select to authenticated
  using (private.is_admin(org_id) or exists (
    select 1 from public.path_enrollments pe where pe.path_id = paths.id and pe.membership_id = private.my_membership_id()));
create policy path_admin_update on public.paths for update to authenticated
  using (private.is_admin(org_id)) with check (private.is_admin(org_id));

create policy path_version_read on public.path_versions for select to authenticated
  using (private.is_admin(org_id) or private.enrolled_in_path_version(id));
create policy path_version_admin_update on public.path_versions for update to authenticated
  using (private.is_admin(org_id) and status = 'draft') with check (private.is_admin(org_id));

create policy path_item_read on public.path_items for select to authenticated
  using (private.is_admin(org_id) or private.enrolled_in_path_version(path_version_id));

create policy path_prereq_read on public.path_item_prereqs for select to authenticated
  using (private.is_admin(org_id) or exists (
    select 1 from public.path_items i where i.id = path_item_prereqs.item_id and private.enrolled_in_path_version(i.path_version_id)));

create policy path_enrollment_read on public.path_enrollments for select to authenticated
  using (private.is_admin(org_id) or membership_id = private.my_membership_id());

create policy path_enrollment_item_read on public.path_enrollment_items for select to authenticated
  using (private.is_admin(org_id) or exists (
    select 1 from public.path_enrollments pe where pe.id = path_enrollment_items.path_enrollment_id and pe.membership_id = private.my_membership_id()));

create policy evidence_read on public.evidence for select to authenticated
  using (private.is_admin(org_id) or membership_id = private.my_membership_id());

create policy review_read on public.reviews for select to authenticated
  using (private.is_admin(org_id) or exists (
    select 1 from public.evidence ev where ev.id = reviews.evidence_id and ev.membership_id = private.my_membership_id()));

create policy clearance_read on public.clearances for select to authenticated
  using (private.is_admin(org_id) or membership_id = private.my_membership_id());

-- ---------------------------------------------------------------------------
-- Admin: paths
-- ---------------------------------------------------------------------------

create function private.require_draft_path_admin(p_version uuid) returns public.path_versions
language plpgsql stable security definer set search_path = ''
as $$
declare v public.path_versions;
begin
  select * into v from public.path_versions where id = p_version;
  if v.id is null or not private.is_admin(v.org_id) then
    raise exception 'not found' using errcode = 'P0002', hint = 'not_found';
  end if;
  if v.status <> 'draft' then
    raise exception 'version is published' using errcode = '42501', hint = 'version_frozen';
  end if;
  return v;
end $$;

create function public.create_path(p_title text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  me public.memberships := private.my_membership();
  p uuid;
begin
  if me.id is null then raise exception 'forbidden' using errcode = '42501', hint = 'forbidden'; end if;
  perform private.require_admin(me.org_id);
  insert into public.paths (org_id, title, created_by) values (me.org_id, trim(p_title), auth.uid()) returning id into p;
  insert into public.path_versions (org_id, path_id, number, title) values (me.org_id, p, 1, trim(p_title));
  perform private.audit(me.org_id, 'path.create', 'path', p, jsonb_build_object('title', trim(p_title)));
  return p;
end $$;

create function public.start_path_draft(p_path_id uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  p public.paths;
  src public.path_versions;
  draft uuid;
begin
  select * into p from public.paths where id = p_path_id;
  if p.id is null or not private.is_admin(p.org_id) then
    raise exception 'not found' using errcode = 'P0002', hint = 'not_found';
  end if;
  select id into draft from public.path_versions where path_id = p.id and status = 'draft';
  if draft is not null then return draft; end if;
  select * into src from public.path_versions where path_id = p.id order by number desc limit 1;
  insert into public.path_versions (org_id, path_id, number, title, description, grants_clearance)
  values (p.org_id, p.id, src.number + 1, src.title, src.description, src.grants_clearance)
  returning id into draft;
  insert into public.path_items (org_id, path_version_id, lineage_id, course_id, position, required)
  select org_id, draft, lineage_id, course_id, position, required from public.path_items where path_version_id = src.id;
  insert into public.path_item_prereqs (org_id, item_id, requires_item_id)
  select pr.org_id, ni.id, nr.id
  from public.path_item_prereqs pr
  join public.path_items oi on oi.id = pr.item_id
  join public.path_items orq on orq.id = pr.requires_item_id
  join public.path_items ni on ni.path_version_id = draft and ni.lineage_id = oi.lineage_id
  join public.path_items nr on nr.path_version_id = draft and nr.lineage_id = orq.lineage_id
  where oi.path_version_id = src.id;
  perform private.audit(p.org_id, 'path.draft', 'path', p.id, jsonb_build_object('version', src.number + 1));
  return draft;
end $$;

-- Adds a course to the end of a draft path. Default prerequisite: the previous item (sequential).
create function public.add_path_item(p_version_id uuid, p_course_id uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v public.path_versions := private.require_draft_path_admin(p_version_id);
  prev uuid;
  item uuid;
begin
  if not exists (select 1 from public.courses where id = p_course_id and org_id = v.org_id) then
    raise exception 'not found' using errcode = 'P0002', hint = 'not_found';
  end if;
  if exists (select 1 from public.path_items where path_version_id = v.id and course_id = p_course_id) then
    raise exception 'already in path' using errcode = '23505', hint = 'duplicate_item';
  end if;
  select id into prev from public.path_items where path_version_id = v.id order by position desc, id desc limit 1;
  insert into public.path_items (org_id, path_version_id, course_id, position)
  values (v.org_id, v.id, p_course_id, coalesce((select max(position) + 1 from public.path_items where path_version_id = v.id), 0))
  returning id into item;
  if prev is not null then
    insert into public.path_item_prereqs (org_id, item_id, requires_item_id) values (v.org_id, item, prev);
  end if;
  return item;
end $$;

create function public.remove_path_item(p_item_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare i public.path_items;
begin
  select * into i from public.path_items where id = p_item_id;
  if i.id is null then raise exception 'not found' using errcode = 'P0002', hint = 'not_found'; end if;
  perform private.require_draft_path_admin(i.path_version_id);
  -- Keep the chain: whatever required this item now requires what it required.
  insert into public.path_item_prereqs (org_id, item_id, requires_item_id)
  select a.org_id, a.item_id, b.requires_item_id
  from public.path_item_prereqs a join public.path_item_prereqs b on b.item_id = i.id
  where a.requires_item_id = i.id and a.item_id <> b.requires_item_id
  on conflict do nothing;
  delete from public.path_items where id = i.id;
end $$;

create function public.move_path_item(p_item_id uuid, p_direction int) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  i public.path_items;
  n public.path_items;
begin
  select * into i from public.path_items where id = p_item_id;
  if i.id is null then raise exception 'not found' using errcode = 'P0002', hint = 'not_found'; end if;
  perform private.require_draft_path_admin(i.path_version_id);
  if p_direction < 0 then
    select * into n from public.path_items where path_version_id = i.path_version_id and (position, id) < (i.position, i.id) order by position desc, id desc limit 1;
  else
    select * into n from public.path_items where path_version_id = i.path_version_id and (position, id) > (i.position, i.id) order by position, id limit 1;
  end if;
  if n.id is null then return; end if;
  with ordered as (
    select id, row_number() over (order by position, id) - 1 as pos from public.path_items where path_version_id = i.path_version_id
  )
  update public.path_items x set position = o.pos from ordered o where x.id = o.id;
  update public.path_items x set position = case
      when x.id = i.id then (select position from public.path_items where id = n.id)
      else (select position from public.path_items where id = i.id) end
   where x.id in (i.id, n.id);
end $$;

-- Sets required/optional and the full prerequisite list for an item. Rejects cycles.
create function public.set_path_item(p_item_id uuid, p_required boolean, p_requires uuid[]) returns void
language plpgsql security definer set search_path = ''
as $$
declare i public.path_items;
begin
  select * into i from public.path_items where id = p_item_id;
  if i.id is null then raise exception 'not found' using errcode = 'P0002', hint = 'not_found'; end if;
  perform private.require_draft_path_admin(i.path_version_id);
  p_requires := coalesce(p_requires, '{}');
  if exists (
    select 1 from unnest(p_requires) r
    where not exists (select 1 from public.path_items x where x.id = r and x.path_version_id = i.path_version_id)
  ) or i.id = any (p_requires) then
    raise exception 'invalid prerequisite' using errcode = '22023', hint = 'invalid_prereq';
  end if;
  delete from public.path_item_prereqs where item_id = i.id;
  if private.prereq_cycle(i.id, p_requires) then
    raise exception 'that would create a loop of prerequisites' using errcode = '22023', hint = 'prereq_cycle';
  end if;
  insert into public.path_item_prereqs (org_id, item_id, requires_item_id)
  select i.org_id, i.id, r from unnest(p_requires) r;
  update public.path_items set required = p_required where id = i.id;
end $$;

create function public.path_problems(p_version_id uuid) returns setof text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v public.path_versions;
  it record;
begin
  select * into v from public.path_versions where id = p_version_id;
  if v.id is null or not private.is_admin(v.org_id) then
    raise exception 'not found' using errcode = 'P0002', hint = 'not_found';
  end if;
  if not exists (select 1 from public.path_items where path_version_id = v.id and required) then
    return next 'Add at least one required course.';
  end if;
  for it in
    select pi.*, c.title as course_title, c.archived_at,
      (select cv.id from public.course_versions cv where cv.course_id = c.id and cv.status = 'published') as published_version
    from public.path_items pi join public.courses c on c.id = pi.course_id
    where pi.path_version_id = v.id order by pi.position
  loop
    if it.archived_at is not null then
      return next format('“%s” is archived. Restore it or remove it from the path.', it.course_title);
    elsif it.published_version is null then
      return next format('Publish “%s” before publishing this path.', it.course_title);
    elsif it.required and not exists (select 1 from public.lessons where course_version_id = it.published_version and required) then
      return next format('“%s” has no required lessons, so it can never be completed. Make it optional or add a required lesson.', it.course_title);
    end if;
    if private.prereq_cycle(it.id, array(select requires_item_id from public.path_item_prereqs where item_id = it.id)) then
      return next format('“%s” is part of a prerequisite loop.', it.course_title);
    end if;
  end loop;
end $$;

create function public.publish_path(p_version_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v public.path_versions := private.require_draft_path_admin(p_version_id);
  problem text;
begin
  select p into problem from public.path_problems(v.id) p limit 1;
  if problem is not null then
    raise exception '%', problem using errcode = 'P0001', hint = 'not_publishable';
  end if;
  -- Pin each course to its current published version.
  update public.path_items pi set course_version_id = cv.id
    from public.course_versions cv
   where pi.path_version_id = v.id and cv.course_id = pi.course_id and cv.status = 'published';
  update public.path_versions set status = 'retired' where path_id = v.path_id and status = 'published';
  update public.path_versions set status = 'published', published_at = now(), published_by = auth.uid() where id = v.id;
  update public.paths set archived_at = null where id = v.path_id;
  perform private.audit(v.org_id, 'path.publish', 'path', v.path_id, jsonb_build_object('version', v.number));
end $$;

create function public.archive_path(p_path_id uuid, p_archived boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare p public.paths;
begin
  select * into p from public.paths where id = p_path_id;
  if p.id is null or not private.is_admin(p.org_id) then
    raise exception 'not found' using errcode = 'P0002', hint = 'not_found';
  end if;
  update public.paths set archived_at = case when p_archived then now() else null end where id = p.id;
  perform private.audit(p.org_id, case when p_archived then 'path.archive' else 'path.unarchive' end, 'path', p.id, '{}');
end $$;

-- Assign a published path to people, a role and/or a cohort. Existing assignments are skipped;
-- courses the person already has (from another path) are reused, not duplicated.
create function public.assign_path(p_path_id uuid, p_membership_ids uuid[], p_role public.app_role, p_cohort_id uuid, p_due_at timestamptz)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  p public.paths;
  v public.path_versions;
  m public.memberships;
  it public.path_items;
  pe uuid;
  e uuid;
  created int := 0;
  skipped int := 0;
begin
  select * into p from public.paths where id = p_path_id;
  if p.id is null or not private.is_admin(p.org_id) then
    raise exception 'not found' using errcode = 'P0002', hint = 'not_found';
  end if;
  if p.archived_at is not null then
    raise exception 'path is archived' using errcode = 'P0001', hint = 'archived';
  end if;
  select * into v from public.path_versions where path_id = p.id and status = 'published';
  if v.id is null then
    raise exception 'publish the path first' using errcode = 'P0001', hint = 'not_published';
  end if;
  if p_due_at is not null and p_due_at < now() - interval '1 day' then
    raise exception 'due date is in the past' using errcode = '22023', hint = 'invalid_due';
  end if;
  if p_cohort_id is not null and not exists (select 1 from public.cohorts where id = p_cohort_id and org_id = p.org_id) then
    raise exception 'invalid cohort' using errcode = '22023', hint = 'invalid_cohort';
  end if;
  if p_role = 'admin' then
    raise exception 'admins are not assigned training' using errcode = '22023', hint = 'invalid_role';
  end if;

  for m in
    select distinct mm.* from public.memberships mm
    where mm.org_id = p.org_id and mm.active and mm.role in ('sales', 'tech')
      and (mm.id = any (coalesce(p_membership_ids, '{}'))
           or (p_role is not null and mm.role = p_role)
           or (p_cohort_id is not null and exists (
                 select 1 from public.cohort_members cm where cm.cohort_id = p_cohort_id and cm.membership_id = mm.id)))
  loop
    if exists (select 1 from public.path_enrollments where membership_id = m.id and path_id = p.id) then
      skipped := skipped + 1;
      continue;
    end if;
    insert into public.path_enrollments (org_id, membership_id, path_id, path_version_id, assigned_by, due_at)
    values (p.org_id, m.id, p.id, v.id, auth.uid(), p_due_at)
    returning id into pe;
    for it in select * from public.path_items where path_version_id = v.id order by position loop
      e := private.ensure_enrollment(p.org_id, m.id, it.course_id, it.course_version_id, p_due_at, it.required);
      insert into public.path_enrollment_items (org_id, path_enrollment_id, path_item_id, enrollment_id)
      values (p.org_id, pe, it.id, e);
    end loop;
    -- Everything may already be complete from shared courses.
    perform private.recompute_path_enrollment(pe);
    created := created + 1;
  end loop;

  perform private.audit(p.org_id, 'path.assign', 'path', p.id, jsonb_build_object(
    'version', v.number, 'created', created, 'skipped', skipped, 'due_at', p_due_at,
    'role', p_role, 'cohort', p_cohort_id, 'people', coalesce(array_length(p_membership_ids, 1), 0)));
  return jsonb_build_object('created', created, 'skipped', skipped);
end $$;

-- ---------------------------------------------------------------------------
-- Practical evidence and reviews
-- ---------------------------------------------------------------------------

create function public.submit_evidence(p_requirement_id uuid, p_body text, p_request_key uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  r public.requirements := private.my_requirement(p_requirement_id);
  l public.lessons;
  existing public.evidence;
  latest public.evidence;
  ev public.evidence;
begin
  select * into existing from public.evidence where requirement_id = r.id and request_key = p_request_key;
  if existing.id is not null then
    return jsonb_build_object('evidence_id', existing.id, 'revision', existing.revision, 'status', existing.status);
  end if;
  select * into l from public.lessons where id = r.lesson_id;
  if not l.require_approval then
    raise exception 'this lesson has no sign-off' using errcode = '22023', hint = 'no_review';
  end if;
  if (l.require_ack and r.acknowledged_at is null)
     or (l.require_practice and r.practice_done_at is null)
     or (exists (select 1 from public.questions where lesson_id = l.id) and r.quiz_passed_at is null) then
    raise exception 'finish the reading, practice and quiz first' using errcode = '55000', hint = 'evidence_early';
  end if;
  if length(trim(coalesce(p_body, ''))) = 0 or length(p_body) > 10000 then
    raise exception 'describe what you did' using errcode = '22023', hint = 'invalid_evidence';
  end if;
  select * into latest from public.evidence where requirement_id = r.id order by revision desc limit 1;
  if latest.status = 'pending' then
    raise exception 'your last submission is waiting for review' using errcode = '55000', hint = 'review_pending';
  end if;
  if latest.status = 'approved' or r.approved_at is not null then
    raise exception 'already approved' using errcode = '55000', hint = 'already_approved';
  end if;
  insert into public.evidence (org_id, requirement_id, membership_id, revision, body, request_key)
  values (r.org_id, r.id, private.my_membership_id(), coalesce(latest.revision, 0) + 1, p_body, p_request_key)
  returning * into ev;
  update public.requirements set last_opened_at = now() where id = r.id;
  return jsonb_build_object('evidence_id', ev.id, 'revision', ev.revision, 'status', ev.status);
end $$;

-- p_checks: { "<rubric id>": true|false }. Approval needs every rubric item; a revision request
-- needs a comment.
create function public.review_evidence(p_evidence_id uuid, p_checks jsonb, p_decision public.review_decision, p_comments text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  ev public.evidence;
  r public.requirements;
  l public.lessons;
  learner uuid;
begin
  select * into ev from public.evidence where id = p_evidence_id for update;
  if ev.id is null or not private.is_admin(ev.org_id) then
    raise exception 'not found' using errcode = 'P0002', hint = 'not_found';
  end if;
  select user_id into learner from public.memberships where id = ev.membership_id;
  if learner = auth.uid() then
    raise exception 'you cannot review your own work' using errcode = '42501', hint = 'self_review';
  end if;
  if ev.status <> 'pending' or exists (select 1 from public.evidence x where x.requirement_id = ev.requirement_id and x.revision > ev.revision) then
    raise exception 'this submission was already reviewed' using errcode = '40001', hint = 'stale';
  end if;
  select * into r from public.requirements where id = ev.requirement_id for update;
  select * into l from public.lessons where id = r.lesson_id;
  if jsonb_typeof(coalesce(p_checks, '{}'::jsonb)) <> 'object' then
    raise exception 'invalid checks' using errcode = '22023', hint = 'invalid_review';
  end if;
  if p_decision = 'approved' and exists (
    select 1 from jsonb_array_elements(l.rubric) x where coalesce((p_checks ->> (x ->> 'id'))::boolean, false) is not true
  ) then
    raise exception 'tick every checklist item to approve' using errcode = '22023', hint = 'rubric_incomplete';
  end if;
  if p_decision = 'changes_requested' and length(trim(coalesce(p_comments, ''))) = 0 then
    raise exception 'say what needs to change' using errcode = '22023', hint = 'comment_required';
  end if;

  insert into public.reviews (org_id, evidence_id, reviewer_id, checks, decision, comments)
  values (ev.org_id, ev.id, auth.uid(), coalesce(p_checks, '{}'::jsonb), p_decision, coalesce(trim(p_comments), ''));
  update public.evidence set status = p_decision::text::public.evidence_status where id = ev.id;
  if p_decision = 'approved' then
    update public.requirements set approved_at = now() where id = r.id;
    perform private.recompute(r.id);
  end if;
  perform private.audit(ev.org_id, 'evidence.' || p_decision::text, 'evidence', ev.id, jsonb_build_object('revision', ev.revision));
end $$;

create function public.revoke_clearance(p_clearance_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = ''
as $$
declare c public.clearances;
begin
  select * into c from public.clearances where id = p_clearance_id for update;
  if c.id is null or not private.is_admin(c.org_id) then
    raise exception 'not found' using errcode = 'P0002', hint = 'not_found';
  end if;
  if c.revoked_at is not null then
    raise exception 'already revoked' using errcode = '40001', hint = 'stale';
  end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'give a reason' using errcode = '22023', hint = 'reason_required';
  end if;
  update public.clearances set revoked_at = now(), revoked_by = auth.uid(), revoke_reason = trim(p_reason) where id = c.id;
  perform private.audit(c.org_id, 'clearance.revoke', 'clearance', c.id, jsonb_build_object('reason', trim(p_reason)));
end $$;

-- Locked course enrollments and what blocks them. Admins see everyone in their org; learners see their own.
create function public.learner_locks()
returns table (membership_id uuid, enrollment_id uuid, blocked_by text[])
language sql stable security definer set search_path = ''
as $$
  select e.membership_id, e.id, array_agg(distinct cv.title order by cv.title)
  from public.enrollments e
  join public.path_enrollment_items pei on pei.enrollment_id = e.id
  join public.path_item_prereqs pr on pr.item_id = pei.path_item_id
  join public.path_enrollment_items pei2 on pei2.path_enrollment_id = pei.path_enrollment_id and pei2.path_item_id = pr.requires_item_id
  join public.enrollments e2 on e2.id = pei2.enrollment_id and e2.completed_at is null
  join public.course_versions cv on cv.id = e2.course_version_id
  where e.org_id = (private.my_membership()).org_id
    and (private.is_admin(e.org_id) or e.membership_id = private.my_membership_id())
    and private.enrollment_locked(e.id)
  group by e.membership_id, e.id
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on all functions in schema private from public;
grant execute on function private.my_membership(), private.is_member(uuid), private.is_admin(uuid),
  private.my_membership_id(), private.enrolled_in_version(uuid), private.lesson_version(uuid),
  private.is_allowed_video(text), private.enrolled_in_path_version(uuid)
  to authenticated, service_role;

do $$
declare f text;
begin
  foreach f in array array[
    'public.create_path(text)',
    'public.start_path_draft(uuid)',
    'public.add_path_item(uuid, uuid)',
    'public.remove_path_item(uuid)',
    'public.move_path_item(uuid, int)',
    'public.set_path_item(uuid, boolean, uuid[])',
    'public.path_problems(uuid)',
    'public.publish_path(uuid)',
    'public.archive_path(uuid, boolean)',
    'public.assign_path(uuid, uuid[], public.app_role, uuid, timestamptz)',
    'public.submit_evidence(uuid, text, uuid)',
    'public.review_evidence(uuid, jsonb, public.review_decision, text)',
    'public.revoke_clearance(uuid, text)',
    'public.learner_locks()'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
