-- Platypus Academy · Milestone 2 · courses, versions, lessons, quizzes, progress
--
-- Curriculum is admin-defined (DECISIONS.md D-011). Publishing freezes a course
-- version; learners stay on the version they were assigned. Answer keys live in a
-- table no client role can read; grading happens in the database.

create type public.version_status as enum ('draft', 'published', 'retired');

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create function private.my_membership_id() returns uuid
language sql stable security definer set search_path = ''
as $$ select m.id from public.memberships m where m.user_id = auth.uid() and m.active $$;

-- Only YouTube and Vimeo links are allowed for embedded video (spec).
create function private.is_allowed_video(url text) returns boolean
language sql immutable set search_path = ''
as $$
  select url ~* '^https://(www\.)?(youtube\.com/watch\?v=[A-Za-z0-9_-]{6,20}([&#].*)?|youtu\.be/[A-Za-z0-9_-]{6,20}([?#].*)?|youtube\.com/embed/[A-Za-z0-9_-]{6,20}|vimeo\.com/[0-9]{5,12}|player\.vimeo\.com/video/[0-9]{5,12})$'
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.courses (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete restrict,
  title       text not null check (length(trim(title)) between 1 and 120),
  created_by  uuid references auth.users (id) on delete set null,
  archived_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (org_id, id)
);

create table public.course_versions (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null,
  course_id    uuid not null,
  number       int not null check (number > 0),
  status       public.version_status not null default 'draft',
  title        text not null check (length(trim(title)) between 1 and 120),
  description  text not null default '' check (length(description) <= 2000),
  pass_mark    int not null default 80 check (pass_mark between 1 and 100),
  published_at timestamptz,
  published_by uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (course_id, number),
  unique (org_id, id),
  check ((status = 'draft') = (published_at is null)),
  foreign key (org_id, course_id) references public.courses (org_id, id) on delete cascade
);
create unique index course_versions_one_draft on public.course_versions (course_id) where status = 'draft';

create table public.lessons (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null,
  course_version_id uuid not null,
  -- Same lesson across versions keeps its lineage id (notes and migrations use it).
  lineage_id        uuid not null default gen_random_uuid(),
  position          int not null default 0 check (position >= 0),
  title             text not null check (length(trim(title)) between 1 and 120),
  objective         text not null default '' check (length(objective) <= 500),
  minutes           int not null default 5 check (minutes between 1 and 240),
  body              text not null default '' check (length(body) <= 50000),
  video_url         text check (video_url is null or private.is_allowed_video(video_url)),
  require_ack       boolean not null default true,
  practice_prompt   text not null default '' check (length(practice_prompt) <= 2000),
  require_practice  boolean not null default false,
  required          boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (course_version_id, lineage_id),
  unique (org_id, id),
  check (not require_practice or length(trim(practice_prompt)) > 0),
  foreign key (org_id, course_version_id) references public.course_versions (org_id, id) on delete cascade
);
create index lessons_version_idx on public.lessons (course_version_id, position);

create table public.questions (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null,
  lesson_id  uuid not null,
  position   int not null default 0,
  prompt     text not null check (length(trim(prompt)) between 1 and 1000),
  -- [{ "id": "<stable id>", "text": "..." }], 2–6 options
  options    jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 6),
  points     int not null default 1 check (points between 1 and 10),
  created_at timestamptz not null default now(),
  unique (org_id, id),
  foreign key (org_id, lesson_id) references public.lessons (org_id, id) on delete cascade
);
create index questions_lesson_idx on public.questions (lesson_id, position);

-- Answer keys: never readable by anon/authenticated (no grants at all).
create table public.question_keys (
  question_id       uuid primary key references public.questions (id) on delete cascade,
  org_id            uuid not null references public.organizations (id) on delete restrict,
  correct_option_id text not null check (length(correct_option_id) between 1 and 64),
  explanation       text not null default '' check (length(explanation) <= 2000)
);

create table public.enrollments (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null,
  membership_id     uuid not null,
  course_id         uuid not null,
  course_version_id uuid not null,
  assigned_by       uuid references auth.users (id) on delete set null,
  assigned_at       timestamptz not null default now(),
  due_at            timestamptz,
  completed_at      timestamptz,
  created_at        timestamptz not null default now(),
  unique (org_id, id),
  -- Avoid duplicate assignments of the same course to the same person.
  unique (membership_id, course_id),
  foreign key (org_id, membership_id) references public.memberships (org_id, id) on delete cascade,
  foreign key (org_id, course_id) references public.courses (org_id, id) on delete cascade,
  foreign key (org_id, course_version_id) references public.course_versions (org_id, id) on delete restrict
);

create table public.requirements (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null,
  enrollment_id    uuid not null,
  lesson_id        uuid not null,
  position         int not null,
  required         boolean not null,
  acknowledged_at  timestamptz,
  practice_done_at timestamptz,
  quiz_passed_at   timestamptz,
  completed_at     timestamptz,
  last_opened_at   timestamptz,
  position_seconds int not null default 0 check (position_seconds >= 0),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (enrollment_id, lesson_id),
  unique (org_id, id),
  foreign key (org_id, enrollment_id) references public.enrollments (org_id, id) on delete cascade,
  foreign key (org_id, lesson_id) references public.lessons (org_id, id) on delete restrict
);
create index requirements_enrollment_idx on public.requirements (enrollment_id, position);

create table public.attempts (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null,
  requirement_id uuid not null,
  membership_id  uuid not null,
  request_key    uuid not null,
  answers        jsonb not null,
  score_points   int not null,
  max_points     int not null check (max_points > 0),
  passed         boolean not null,
  submitted_at   timestamptz not null default now(),
  unique (requirement_id, request_key),
  foreign key (org_id, requirement_id) references public.requirements (org_id, id) on delete cascade,
  foreign key (org_id, membership_id) references public.memberships (org_id, id) on delete cascade
);
create index attempts_requirement_idx on public.attempts (requirement_id, submitted_at);

create table public.notes (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null,
  membership_id     uuid not null,
  lesson_lineage_id uuid not null,
  body              text not null default '' check (length(body) <= 10000),
  updated_at        timestamptz not null default now(),
  unique (membership_id, lesson_lineage_id),
  foreign key (org_id, membership_id) references public.memberships (org_id, id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- Integrity: published content is frozen; results are append-only
-- ---------------------------------------------------------------------------

create trigger courses_touch before update on public.courses
  for each row execute function private.touch_updated_at();
create trigger course_versions_touch before update on public.course_versions
  for each row execute function private.touch_updated_at();
create trigger lessons_touch before update on public.lessons
  for each row execute function private.touch_updated_at();
create trigger requirements_touch before update on public.requirements
  for each row execute function private.touch_updated_at();

create function private.version_guard() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and old.status <> 'draft' then
    -- Only allowed change to a published version is retiring it.
    if not (old.status = 'published' and new.status = 'retired'
            and new.title = old.title and new.description = old.description
            and new.pass_mark = old.pass_mark and new.number = old.number) then
      raise exception 'published course versions are read-only' using errcode = '42501', hint = 'version_frozen';
    end if;
  end if;
  if tg_op = 'DELETE' and old.status <> 'draft' then
    raise exception 'published course versions cannot be deleted' using errcode = '42501', hint = 'version_frozen';
  end if;
  return coalesce(new, old);
end $$;

create trigger course_versions_guard before update or delete on public.course_versions
  for each row execute function private.version_guard();

-- Lessons, questions and keys can only change while their version is a draft.
create function private.content_guard() returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_status public.version_status;
  v_lesson uuid;
begin
  if tg_table_name = 'lessons' then
    select status into v_status from public.course_versions where id = coalesce(new.course_version_id, old.course_version_id);
  else
    if tg_table_name = 'questions' then
      v_lesson := coalesce(new.lesson_id, old.lesson_id);
    else
      select q.lesson_id into v_lesson from public.questions q where q.id = coalesce(new.question_id, old.question_id);
    end if;
    select cv.status into v_status
      from public.lessons l join public.course_versions cv on cv.id = l.course_version_id
     where l.id = v_lesson;
  end if;
  -- During cascading deletes of a draft the parent may already be gone (null).
  if v_status is not null and v_status <> 'draft' then
    raise exception 'published course content is read-only' using errcode = '42501', hint = 'version_frozen';
  end if;
  return coalesce(new, old);
end $$;

create trigger lessons_guard before insert or update or delete on public.lessons
  for each row execute function private.content_guard();
create trigger questions_guard before insert or update or delete on public.questions
  for each row execute function private.content_guard();
create trigger question_keys_guard before insert or update or delete on public.question_keys
  for each row execute function private.content_guard();

create trigger attempts_immutable before update or delete on public.attempts
  for each row execute function private.audit_immutable();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.courses         enable row level security;
alter table public.course_versions enable row level security;
alter table public.lessons         enable row level security;
alter table public.questions       enable row level security;
alter table public.question_keys   enable row level security;
alter table public.enrollments     enable row level security;
alter table public.requirements    enable row level security;
alter table public.attempts        enable row level security;
alter table public.notes           enable row level security;

revoke all on public.courses, public.course_versions, public.lessons, public.questions, public.question_keys,
              public.enrollments, public.requirements, public.attempts, public.notes
  from anon, authenticated;

grant select on public.courses, public.course_versions, public.lessons, public.questions,
                public.enrollments, public.requirements, public.attempts to authenticated;
-- question_keys: intentionally no grants.

-- Admins edit drafts directly; status/version changes go through functions.
grant update (title, archived_at) on public.courses to authenticated;
grant update (title, description, pass_mark) on public.course_versions to authenticated;
grant update (title, objective, minutes, body, video_url, require_ack, practice_prompt, require_practice, required)
  on public.lessons to authenticated;
grant select, insert, update, delete on public.notes to authenticated;

-- Learners see content only for versions they are enrolled in.
create function private.enrolled_in_version(p_version uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.enrollments e
    where e.course_version_id = p_version and e.membership_id = private.my_membership_id()
  )
$$;

create function private.lesson_version(p_lesson uuid) returns uuid
language sql stable security definer set search_path = ''
as $$ select course_version_id from public.lessons where id = p_lesson $$;

create policy course_read on public.courses for select to authenticated
  using (
    private.is_admin(org_id)
    or exists (select 1 from public.enrollments e where e.course_id = courses.id and e.membership_id = private.my_membership_id())
  );
create policy course_admin_update on public.courses for update to authenticated
  using (private.is_admin(org_id)) with check (private.is_admin(org_id));

create policy version_read on public.course_versions for select to authenticated
  using (private.is_admin(org_id) or private.enrolled_in_version(id));
create policy version_admin_update on public.course_versions for update to authenticated
  using (private.is_admin(org_id) and status = 'draft') with check (private.is_admin(org_id));

create policy lesson_read on public.lessons for select to authenticated
  using (private.is_admin(org_id) or private.enrolled_in_version(course_version_id));
create policy lesson_admin_update on public.lessons for update to authenticated
  using (private.is_admin(org_id)) with check (private.is_admin(org_id));

create policy question_read on public.questions for select to authenticated
  using (private.is_admin(org_id) or private.enrolled_in_version(private.lesson_version(lesson_id)));

create policy enrollment_read on public.enrollments for select to authenticated
  using (private.is_admin(org_id) or membership_id = private.my_membership_id());

create policy requirement_read on public.requirements for select to authenticated
  using (
    private.is_admin(org_id)
    or exists (select 1 from public.enrollments e where e.id = requirements.enrollment_id and e.membership_id = private.my_membership_id())
  );

create policy attempt_read on public.attempts for select to authenticated
  using (private.is_admin(org_id) or membership_id = private.my_membership_id());

-- Notes are private to their author. Admins cannot read them.
create policy note_owner on public.notes for all to authenticated
  using (membership_id = private.my_membership_id())
  with check (
    membership_id = private.my_membership_id()
    and org_id = (select (private.my_membership()).org_id)
  );

-- ---------------------------------------------------------------------------
-- Admin authoring functions
-- ---------------------------------------------------------------------------

create function private.require_draft_admin(p_version uuid) returns public.course_versions
language plpgsql stable security definer set search_path = ''
as $$
declare v public.course_versions;
begin
  select * into v from public.course_versions where id = p_version;
  if v.id is null or not private.is_admin(v.org_id) then
    raise exception 'not found' using errcode = 'P0002', hint = 'not_found';
  end if;
  if v.status <> 'draft' then
    raise exception 'version is published' using errcode = '42501', hint = 'version_frozen';
  end if;
  return v;
end $$;

create function public.create_course(p_title text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  me public.memberships := private.my_membership();
  c uuid;
begin
  if me.id is null then raise exception 'forbidden' using errcode = '42501', hint = 'forbidden'; end if;
  perform private.require_admin(me.org_id);
  insert into public.courses (org_id, title, created_by) values (me.org_id, trim(p_title), auth.uid()) returning id into c;
  insert into public.course_versions (org_id, course_id, number, title) values (me.org_id, c, 1, trim(p_title));
  perform private.audit(me.org_id, 'course.create', 'course', c, jsonb_build_object('title', trim(p_title)));
  return c;
end $$;

-- Returns the course's draft, creating one from the latest published version if needed.
create function public.start_draft(p_course_id uuid) returns uuid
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
                                video_url, require_ack, practice_prompt, require_practice, required)
    values (l.org_id, draft, l.lineage_id, l.position, l.title, l.objective, l.minutes, l.body,
            l.video_url, l.require_ack, l.practice_prompt, l.require_practice, l.required)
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

create function public.add_lesson(p_version_id uuid, p_title text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v public.course_versions := private.require_draft_admin(p_version_id);
  id uuid;
begin
  insert into public.lessons (org_id, course_version_id, position, title)
  values (v.org_id, v.id,
          coalesce((select max(position) + 1 from public.lessons where course_version_id = v.id), 0),
          trim(p_title))
  returning lessons.id into id;
  return id;
end $$;

create function public.move_lesson(p_lesson_id uuid, p_direction int) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  l public.lessons;
  neighbour public.lessons;
begin
  select * into l from public.lessons where id = p_lesson_id;
  if l.id is null then raise exception 'not found' using errcode = 'P0002', hint = 'not_found'; end if;
  perform private.require_draft_admin(l.course_version_id);
  if p_direction < 0 then
    select * into neighbour from public.lessons
     where course_version_id = l.course_version_id and (position, id) < (l.position, l.id)
     order by position desc, id desc limit 1;
  else
    select * into neighbour from public.lessons
     where course_version_id = l.course_version_id and (position, id) > (l.position, l.id)
     order by position, id limit 1;
  end if;
  if neighbour.id is null then return; end if;
  -- Renumber the whole outline so ties can never occur, then swap.
  with ordered as (
    select id, row_number() over (order by position, id) - 1 as pos
    from public.lessons where course_version_id = l.course_version_id
  )
  update public.lessons x set position = o.pos from ordered o where x.id = o.id;
  update public.lessons x set position = case
      when x.id = l.id then (select position from public.lessons where id = neighbour.id)
      else (select position from public.lessons where id = l.id) end
   where x.id in (l.id, neighbour.id);
end $$;

create function public.delete_lesson(p_lesson_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare l public.lessons;
begin
  select * into l from public.lessons where id = p_lesson_id;
  if l.id is null then raise exception 'not found' using errcode = 'P0002', hint = 'not_found'; end if;
  perform private.require_draft_admin(l.course_version_id);
  delete from public.lessons where id = l.id;
end $$;

-- Replaces a draft lesson's questions and keys atomically. Optimistic concurrency:
-- p_expected_updated_at must match the lesson's current updated_at.
-- p_questions: [{ prompt, points, options: [{id, text}], correct_option_id, explanation }]
create function public.save_lesson(p_lesson_id uuid, p_fields jsonb, p_questions jsonb, p_expected_updated_at timestamptz)
returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare
  l public.lessons;
  q jsonb;
  i int := 0;
  new_q uuid;
  ids text[];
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

-- Admin-only read of answer keys for the builder.
create function public.lesson_answer_keys(p_lesson_id uuid)
returns table (question_id uuid, correct_option_id text, explanation text)
language plpgsql stable security definer set search_path = ''
as $$
declare l public.lessons;
begin
  select * into l from public.lessons where id = p_lesson_id;
  if l.id is null or not private.is_admin(l.org_id) then
    raise exception 'not found' using errcode = 'P0002', hint = 'not_found';
  end if;
  return query
    select k.question_id, k.correct_option_id, k.explanation
    from public.question_keys k join public.questions q on q.id = k.question_id
    where q.lesson_id = l.id;
end $$;

-- Problems that block publishing (empty = publishable).
create function public.version_problems(p_version_id uuid) returns setof text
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
    if l.required and not l.require_ack and not l.require_practice and l.qcount = 0 then
      return next format('“%s” is required but has nothing to complete. Turn on the reading acknowledgement, a practice, or add a quiz.', l.title);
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

create function public.publish_version(p_version_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v public.course_versions := private.require_draft_admin(p_version_id);
  problem text;
begin
  select p into problem from public.version_problems(v.id) p limit 1;
  if problem is not null then
    raise exception '%', problem using errcode = 'P0001', hint = 'not_publishable';
  end if;
  update public.course_versions set status = 'retired'
   where course_id = v.course_id and status = 'published';
  update public.course_versions set status = 'published', published_at = now(), published_by = auth.uid()
   where id = v.id;
  update public.courses set archived_at = null where id = v.course_id;
  perform private.audit(v.org_id, 'course.publish', 'course', v.course_id, jsonb_build_object('version', v.number));
end $$;

-- Assign the course's current published version. Existing assignments are skipped.
create function public.assign_course(p_course_id uuid, p_membership_ids uuid[], p_due_at timestamptz)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  c public.courses;
  v public.course_versions;
  m public.memberships;
  e uuid;
  created int := 0;
  skipped int := 0;
begin
  select * into c from public.courses where id = p_course_id;
  if c.id is null or not private.is_admin(c.org_id) then
    raise exception 'not found' using errcode = 'P0002', hint = 'not_found';
  end if;
  if c.archived_at is not null then
    raise exception 'course is archived' using errcode = 'P0001', hint = 'archived';
  end if;
  select * into v from public.course_versions where course_id = c.id and status = 'published';
  if v.id is null then
    raise exception 'publish the course first' using errcode = 'P0001', hint = 'not_published';
  end if;
  if p_due_at is not null and p_due_at < now() - interval '1 day' then
    raise exception 'due date is in the past' using errcode = '22023', hint = 'invalid_due';
  end if;

  for m in
    select * from public.memberships
    where id = any (p_membership_ids) and org_id = c.org_id and active and role in ('sales', 'tech')
  loop
    if exists (select 1 from public.enrollments where membership_id = m.id and course_id = c.id) then
      skipped := skipped + 1;
      continue;
    end if;
    insert into public.enrollments (org_id, membership_id, course_id, course_version_id, assigned_by, due_at)
    values (c.org_id, m.id, c.id, v.id, auth.uid(), p_due_at)
    returning id into e;
    insert into public.requirements (org_id, enrollment_id, lesson_id, position, required)
    select c.org_id, e, l.id, row_number() over (order by l.position, l.id) - 1, l.required
    from public.lessons l where l.course_version_id = v.id;
    created := created + 1;
  end loop;
  -- Count requested ids that were not eligible as skipped too.
  skipped := skipped + greatest(0, coalesce(array_length(p_membership_ids, 1), 0) - created - skipped);

  perform private.audit(c.org_id, 'course.assign', 'course', c.id,
    jsonb_build_object('version', v.number, 'created', created, 'skipped', skipped, 'due_at', p_due_at));
  return jsonb_build_object('created', created, 'skipped', skipped);
end $$;

create function public.archive_course(p_course_id uuid, p_archived boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare c public.courses;
begin
  select * into c from public.courses where id = p_course_id;
  if c.id is null or not private.is_admin(c.org_id) then
    raise exception 'not found' using errcode = 'P0002', hint = 'not_found';
  end if;
  update public.courses set archived_at = case when p_archived then now() else null end where id = c.id;
  perform private.audit(c.org_id, case when p_archived then 'course.archive' else 'course.unarchive' end, 'course', c.id, '{}');
end $$;

-- ---------------------------------------------------------------------------
-- Learner progress functions
-- ---------------------------------------------------------------------------

-- Locks and returns the caller's own requirement, or raises not_found.
create function private.my_requirement(p_requirement_id uuid) returns public.requirements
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
  return r;
end $$;

-- Marks a requirement complete once every configured condition is met (never un-completes).
create function private.recompute(p_requirement_id uuid) returns public.requirements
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
       and (l.require_ack or l.require_practice or has_quiz) then
      update public.requirements set completed_at = now() where id = r.id returning * into r;
    end if;
  end if;
  if r.completed_at is not null and not exists (
    select 1 from public.requirements x
    where x.enrollment_id = r.enrollment_id and x.required and x.completed_at is null
  ) then
    update public.enrollments set completed_at = coalesce(completed_at, now()) where id = r.enrollment_id;
  end if;
  return r;
end $$;

-- Records that the learner opened a lesson (drives Resume across devices).
create function public.open_requirement(p_requirement_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare r public.requirements := private.my_requirement(p_requirement_id);
begin
  update public.requirements set last_opened_at = now() where id = r.id;
end $$;

-- Learner-reported progress. Only these fields; flags can be set but never cleared.
create function public.update_progress(p_requirement_id uuid, p_acknowledge boolean, p_practice_done boolean, p_position_seconds int)
returns public.requirements
language plpgsql security definer set search_path = ''
as $$
declare
  r public.requirements := private.my_requirement(p_requirement_id);
  l public.lessons;
begin
  select * into l from public.lessons where id = r.lesson_id;
  if p_practice_done and length(trim(l.practice_prompt)) = 0 then
    raise exception 'this lesson has no practice' using errcode = '22023', hint = 'invalid_progress';
  end if;
  update public.requirements set
    acknowledged_at  = case when p_acknowledge then coalesce(acknowledged_at, now()) else acknowledged_at end,
    practice_done_at = case when p_practice_done then coalesce(practice_done_at, now()) else practice_done_at end,
    position_seconds = greatest(0, least(coalesce(p_position_seconds, position_seconds), 86400)),
    last_opened_at   = now()
  where id = r.id;
  return private.recompute(r.id);
end $$;

-- Server-side grading. Idempotent per request key; attempts are immutable.
-- p_answers: { "<question_id>": "<option_id>", ... }
create function public.submit_attempt(p_requirement_id uuid, p_answers jsonb, p_request_key uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  r public.requirements := private.my_requirement(p_requirement_id);
  v public.course_versions;
  existing public.attempts;
  q record;
  earned int := 0;
  total int := 0;
  passed boolean;
  results jsonb := '[]'::jsonb;
  is_correct boolean;
  att public.attempts;
begin
  select * into existing from public.attempts where requirement_id = r.id and request_key = p_request_key;
  if existing.id is null then
    if jsonb_typeof(p_answers) <> 'object' then
      raise exception 'invalid answers' using errcode = '22023', hint = 'invalid_answers';
    end if;
    select cv.* into v from public.lessons l join public.course_versions cv on cv.id = l.course_version_id where l.id = r.lesson_id;

    for q in
      select qq.id, qq.points, k.correct_option_id
      from public.questions qq join public.question_keys k on k.question_id = qq.id
      where qq.lesson_id = r.lesson_id order by qq.position
    loop
      total := total + q.points;
      if (p_answers ->> q.id::text) = q.correct_option_id then earned := earned + q.points; end if;
    end loop;
    if total = 0 then
      raise exception 'this lesson has no quiz' using errcode = '22023', hint = 'no_quiz';
    end if;
    -- Compare raw points against the threshold before any rounding (engineering.md).
    passed := earned * 100 >= v.pass_mark * total;

    insert into public.attempts (org_id, requirement_id, membership_id, request_key, answers, score_points, max_points, passed)
    values (r.org_id, r.id, private.my_membership_id(), p_request_key, p_answers, earned, total, passed)
    returning * into att;

    if passed then
      update public.requirements set quiz_passed_at = coalesce(quiz_passed_at, now()) where id = r.id;
    end if;
    perform private.recompute(r.id);
  else
    att := existing;
  end if;

  -- Feedback: which questions were right. Explanations only once the attempt passes,
  -- so a failed attempt does not hand out the answers (DECISIONS.md D-014).
  for q in
    select qq.id, k.correct_option_id, k.explanation
    from public.questions qq join public.question_keys k on k.question_id = qq.id
    where qq.lesson_id = r.lesson_id order by qq.position
  loop
    is_correct := (att.answers ->> q.id::text) = q.correct_option_id;
    results := results || jsonb_build_object(
      'question_id', q.id,
      'correct', is_correct,
      'explanation', case when att.passed then q.explanation else null end
    );
  end loop;

  select * into r from public.requirements where id = r.id;
  return jsonb_build_object(
    'attempt_id', att.id,
    'score_points', att.score_points,
    'max_points', att.max_points,
    'passed', att.passed,
    'completed', r.completed_at is not null,
    'results', results
  );
end $$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on all functions in schema private from public;
grant execute on function private.my_membership(), private.is_member(uuid), private.is_admin(uuid),
  private.my_membership_id(), private.enrolled_in_version(uuid), private.lesson_version(uuid),
  private.is_allowed_video(text)
  to authenticated, service_role;

do $$
declare f text;
begin
  foreach f in array array[
    'public.create_course(text)',
    'public.start_draft(uuid)',
    'public.add_lesson(uuid, text)',
    'public.move_lesson(uuid, int)',
    'public.delete_lesson(uuid)',
    'public.save_lesson(uuid, jsonb, jsonb, timestamptz)',
    'public.lesson_answer_keys(uuid)',
    'public.version_problems(uuid)',
    'public.publish_version(uuid)',
    'public.assign_course(uuid, uuid[], timestamptz)',
    'public.archive_course(uuid, boolean)',
    'public.open_requirement(uuid)',
    'public.update_progress(uuid, boolean, boolean, int)',
    'public.submit_attempt(uuid, jsonb, uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
