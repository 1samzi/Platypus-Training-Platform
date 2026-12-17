-- Platypus Academy · Milestone 5 · private files and certificates
--
-- Files live in a private storage bucket that no browser role can read. The app hands out
-- short-lived signed links only after these tables (row-level security) say the person may see
-- the file. Uploads go straight from the browser to storage with a one-time signed upload URL;
-- the server then checks the file's real type and re-saves images before it is marked ready
-- (DECISIONS.md D-033). Only PDF, JPEG, PNG and WebP are accepted.

create type public.file_kind as enum ('lesson_material', 'evidence_photo');
create type public.file_status as enum ('pending', 'ready', 'rejected');

-- ---------------------------------------------------------------------------
-- Storage bucket (private; size and type limits are a second line of defence)
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('academy-files', 'academy-files', false, 10485760,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.files (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations (id) on delete restrict,
  kind           public.file_kind not null,
  lesson_id      uuid,           -- lesson materials
  requirement_id uuid,           -- sign-off photos, attached to evidence when submitted
  evidence_id    uuid,
  membership_id  uuid not null,  -- who uploaded it
  -- Several rows may share an object: a new course draft reuses its source's files.
  storage_path   text not null check (storage_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg|png|webp)$'),
  filename       text not null check (length(trim(filename)) between 1 and 200),
  caption        text not null default '' check (length(caption) <= 300),
  mime           text not null check (mime in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  size_bytes     int not null check (size_bytes between 1 and 10485760),
  status         public.file_status not null default 'pending',
  reject_reason  text check (reject_reason is null or length(reject_reason) <= 300),
  created_at     timestamptz not null default now(),
  ready_at       timestamptz,
  unique (org_id, id),
  check ((kind = 'lesson_material') = (lesson_id is not null)),
  check ((kind = 'evidence_photo') = (requirement_id is not null)),
  check (evidence_id is null or kind = 'evidence_photo'),
  check (kind = 'lesson_material' or mime <> 'application/pdf'),
  check (mime = 'application/pdf' or size_bytes <= 5242880),
  foreign key (org_id, lesson_id) references public.lessons (org_id, id) on delete cascade,
  foreign key (org_id, requirement_id) references public.requirements (org_id, id) on delete cascade,
  foreign key (org_id, evidence_id) references public.evidence (org_id, id) on delete cascade,
  foreign key (org_id, membership_id) references public.memberships (org_id, id) on delete cascade
);
create index files_lesson_idx on public.files (lesson_id) where lesson_id is not null;
create index files_requirement_idx on public.files (requirement_id) where requirement_id is not null;
create index files_evidence_idx on public.files (evidence_id) where evidence_id is not null;
create index files_path_idx on public.files (storage_path);

-- Certificate numbers: 1, 2, 3… per organization, assigned when a clearance is issued.
alter table public.clearances add column certificate_no int;
with numbered as (
  select id, row_number() over (partition by org_id order by granted_at, id) as n from public.clearances
)
update public.clearances c set certificate_no = numbered.n from numbered where numbered.id = c.id;
alter table public.clearances alter column certificate_no set not null;
alter table public.clearances add constraint clearances_certificate_no unique (org_id, certificate_no);

create function private.number_certificate() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('certificate:' || new.org_id::text));
  select coalesce(max(certificate_no), 0) + 1 into new.certificate_no from public.clearances where org_id = new.org_id;
  return new;
end $$;
create trigger clearances_number before insert on public.clearances
  for each row execute function private.number_certificate();

-- ---------------------------------------------------------------------------
-- Integrity
-- ---------------------------------------------------------------------------

-- Lesson materials follow their lesson: frozen once the version is published. Finishing an upload
-- that started on a draft (pending → ready/rejected) and removing unfinished uploads stay allowed.
create function private.file_guard() returns trigger
language plpgsql set search_path = ''
as $$
declare v_status public.version_status;
begin
  if coalesce(new.kind, old.kind) <> 'lesson_material' then return coalesce(new, old); end if;
  select cv.status into v_status
    from public.lessons l join public.course_versions cv on cv.id = l.course_version_id
   where l.id = coalesce(new.lesson_id, old.lesson_id);
  if v_status is null or v_status = 'draft' then return coalesce(new, old); end if;
  if tg_op = 'UPDATE' and old.status = 'pending' and new.lesson_id = old.lesson_id
     and new.storage_path = old.storage_path and new.caption = old.caption then
    return new;
  end if;
  if tg_op = 'DELETE' and old.status <> 'ready' then return old; end if;
  raise exception 'published course content is read-only' using errcode = '42501', hint = 'version_frozen';
end $$;
create trigger files_guard before insert or update or delete on public.files
  for each row execute function private.file_guard();

-- ---------------------------------------------------------------------------
-- Row level security (no direct writes: everything goes through the functions below)
-- ---------------------------------------------------------------------------

alter table public.files enable row level security;
revoke all on public.files from anon, authenticated;
grant select on public.files to authenticated;

-- A learner may open a lesson's content when assigned that version and the course is unlocked.
create function private.can_open_lesson(p_lesson uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.lessons l
    join public.enrollments e on e.course_version_id = l.course_version_id
    where l.id = p_lesson and e.membership_id = private.my_membership_id()
      and not private.enrollment_locked(e.id)
  )
$$;

create policy file_read on public.files for select to authenticated
  using (
    private.is_admin(org_id)
    or (kind = 'evidence_photo' and membership_id = private.my_membership_id())
    or (kind = 'lesson_material' and status = 'ready' and private.can_open_lesson(lesson_id))
  );

-- ---------------------------------------------------------------------------
-- Upload functions (the server then signs an upload URL for the returned path)
-- ---------------------------------------------------------------------------

create function private.file_ext(p_mime text) returns text
language sql immutable set search_path = ''
as $$
  select case p_mime when 'application/pdf' then 'pdf' when 'image/jpeg' then 'jpg'
                     when 'image/png' then 'png' when 'image/webp' then 'webp' end
$$;

create function private.check_upload(p_filename text, p_mime text, p_size int, p_photos_only boolean) returns void
language plpgsql immutable set search_path = ''
as $$
declare
  allowed text := case when p_photos_only then 'JPEG, PNG or WebP' else 'PDF, JPEG, PNG or WebP' end;
  max_mb int := case when p_mime = 'application/pdf' then 10 else 5 end;
begin
  if p_mime is null or private.file_ext(p_mime) is null or (p_photos_only and p_mime = 'application/pdf') then
    raise exception 'only % files are allowed', allowed using errcode = '22023', hint = 'file_type';
  end if;
  if p_size is null or p_size < 1 or p_size > max_mb * 1048576 then
    raise exception 'files must be under % MB', max_mb using errcode = '22023', hint = 'file_size';
  end if;
  if length(trim(coalesce(p_filename, ''))) = 0 or length(p_filename) > 200 then
    raise exception 'file name is missing or too long' using errcode = '22023', hint = 'file_name';
  end if;
end $$;

create function public.begin_lesson_file(p_lesson_id uuid, p_filename text, p_mime text, p_size int, p_caption text default '')
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  l public.lessons;
  v public.course_versions;
  f public.files;
  fid uuid := gen_random_uuid();
begin
  select * into l from public.lessons where id = p_lesson_id;
  if l.id is null or not private.is_admin(l.org_id) then
    raise exception 'not found' using errcode = 'P0002', hint = 'not_found';
  end if;
  select * into v from public.course_versions where id = l.course_version_id;
  if v.status <> 'draft' then
    raise exception 'published course content is read-only' using errcode = '42501', hint = 'version_frozen';
  end if;
  perform private.check_upload(p_filename, p_mime, p_size, false);
  if length(coalesce(p_caption, '')) > 300 then
    raise exception 'caption is too long' using errcode = '22023', hint = 'file_caption';
  end if;
  if (select count(*) from public.files where lesson_id = l.id) >= 20 then
    raise exception 'a lesson can have up to 20 files' using errcode = '54000', hint = 'too_many_files';
  end if;
  insert into public.files (id, org_id, kind, lesson_id, membership_id, storage_path, filename, caption, mime, size_bytes)
  values (fid, l.org_id, 'lesson_material', l.id, private.my_membership_id(),
          l.org_id || '/' || fid || '.' || private.file_ext(p_mime), trim(p_filename), trim(coalesce(p_caption, '')), p_mime, p_size)
  returning * into f;
  perform private.audit(l.org_id, 'file.upload', 'lesson', l.id, jsonb_build_object('file', f.id, 'name', f.filename));
  return jsonb_build_object('id', f.id, 'path', f.storage_path);
end $$;

create function public.begin_evidence_photo(p_requirement_id uuid, p_filename text, p_mime text, p_size int)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  r public.requirements := private.my_requirement(p_requirement_id);
  l public.lessons;
  f public.files;
  fid uuid := gen_random_uuid();
begin
  select * into l from public.lessons where id = r.lesson_id;
  if not l.require_approval then
    raise exception 'this lesson has no sign-off' using errcode = '22023', hint = 'no_review';
  end if;
  if r.approved_at is not null then
    raise exception 'already approved' using errcode = '55000', hint = 'already_approved';
  end if;
  if exists (select 1 from public.evidence where requirement_id = r.id and status = 'pending') then
    raise exception 'your last submission is waiting for review' using errcode = '55000', hint = 'review_pending';
  end if;
  perform private.check_upload(p_filename, p_mime, p_size, true);
  if (select count(*) from public.files where requirement_id = r.id and evidence_id is null and status <> 'rejected') >= 4 then
    raise exception 'add up to 4 photos per submission' using errcode = '54000', hint = 'too_many_files';
  end if;
  insert into public.files (id, org_id, kind, requirement_id, membership_id, storage_path, filename, mime, size_bytes)
  -- Photos are re-saved as JPEG by the server, so the stored object is always .jpg.
  values (fid, r.org_id, 'evidence_photo', r.id, private.my_membership_id(),
          r.org_id || '/' || fid || '.jpg', trim(p_filename), p_mime, p_size)
  returning * into f;
  return jsonb_build_object('id', f.id, 'path', f.storage_path);
end $$;

-- Deletes a file the caller may remove. Returns the storage path when no other record uses the
-- object (the server then removes it from storage), otherwise null.
create function public.delete_file(p_file_id uuid) returns text
language plpgsql security definer set search_path = ''
as $$
declare f public.files;
begin
  select * into f from public.files where id = p_file_id for update;
  if f.id is null then
    raise exception 'not found' using errcode = 'P0002', hint = 'not_found';
  end if;
  if f.kind = 'lesson_material' then
    if not private.is_admin(f.org_id) then
      raise exception 'not found' using errcode = 'P0002', hint = 'not_found';
    end if;
  elsif f.membership_id is distinct from private.my_membership_id() or f.evidence_id is not null then
    -- Submitted photos are part of the review record and cannot be removed.
    raise exception 'not found' using errcode = 'P0002', hint = 'not_found';
  end if;
  delete from public.files where id = f.id;
  if f.kind = 'lesson_material' then
    perform private.audit(f.org_id, 'file.delete', 'lesson', f.lesson_id, jsonb_build_object('file', f.id, 'name', f.filename));
  end if;
  if exists (select 1 from public.files where storage_path = f.storage_path) then return null; end if;
  return f.storage_path;
end $$;

-- ---------------------------------------------------------------------------
-- Certificates
-- ---------------------------------------------------------------------------

-- Everything the certificate page shows. Only the learner and admins of the organization can
-- read it; anyone else gets null.
create function public.certificate(p_clearance_id uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', c.id,
    'number', c.certificate_no,
    'organization', o.name,
    'learner', m.display_name,
    'role', m.role,
    'path', pv.title,
    'granted_at', c.granted_at,
    'revoked_at', c.revoked_at,
    'revoke_reason', case when private.is_admin(c.org_id) then c.revoke_reason end,
    'courses', coalesce((
      select jsonb_agg(cv.title order by pi.position)
      from public.path_enrollment_items pei
      join public.path_items pi on pi.id = pei.path_item_id
      join public.enrollments e on e.id = pei.enrollment_id
      join public.course_versions cv on cv.id = e.course_version_id
      where pei.path_enrollment_id = pe.id and pi.required
    ), '[]'::jsonb),
    'signed_off_by', (
      select rm.display_name
      from public.path_enrollment_items pei
      join public.requirements q on q.enrollment_id = pei.enrollment_id
      join public.evidence ev on ev.requirement_id = q.id
      join public.reviews rv on rv.evidence_id = ev.id and rv.decision = 'approved'
      join public.memberships rm on rm.user_id = rv.reviewer_id and rm.org_id = c.org_id
      where pei.path_enrollment_id = pe.id
      order by rv.reviewed_at desc limit 1
    )
  )
  from public.clearances c
  join public.path_enrollments pe on pe.id = c.path_enrollment_id
  join public.path_versions pv on pv.id = pe.path_version_id
  join public.memberships m on m.id = c.membership_id
  join public.organizations o on o.id = c.org_id
  where c.id = p_clearance_id
    and (private.is_admin(c.org_id) or c.membership_id = private.my_membership_id())
$$;

-- ---------------------------------------------------------------------------
-- Milestone 2/3 functions updated for files
-- ---------------------------------------------------------------------------

-- New drafts carry their source's lesson materials (sharing the stored objects).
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
    insert into public.files (org_id, kind, lesson_id, membership_id, storage_path, filename, caption, mime, size_bytes, status, created_at, ready_at)
    select f.org_id, 'lesson_material', new_lesson, f.membership_id, f.storage_path, f.filename, f.caption, f.mime, f.size_bytes, 'ready', f.created_at, f.ready_at
    from public.files f where f.lesson_id = l.id and f.status = 'ready' order by f.created_at;
  end loop;

  perform private.audit(c.org_id, 'course.draft', 'course', c.id, jsonb_build_object('version', src.number + 1));
  return draft;
end $$;

-- A lesson may now be just a file (for example a PDF guide); publishing waits for uploads.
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
    select ls.*, (select count(*) from public.questions q where q.lesson_id = ls.id) as qcount,
           exists (select 1 from public.files f where f.lesson_id = ls.id and f.status = 'ready') as has_file,
           exists (select 1 from public.files f where f.lesson_id = ls.id and f.status = 'pending') as uploading
    from public.lessons ls where ls.course_version_id = v.id order by ls.position
  loop
    if l.required and not l.require_ack and not l.require_practice and not l.require_approval and l.qcount = 0 then
      return next format('“%s” is required but has nothing to complete. Turn on the reading acknowledgement, a practice, a sign-off, or add a quiz.', l.title);
    end if;
    if length(trim(l.body)) = 0 and l.video_url is null and not l.has_file then
      return next format('“%s” needs reading text, a video or a file.', l.title);
    end if;
    if l.uploading then
      return next format('“%s” has a file that is still uploading.', l.title);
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

-- Submitted photos become part of the evidence record.
create or replace function public.submit_evidence(p_requirement_id uuid, p_body text, p_request_key uuid) returns jsonb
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
  if exists (select 1 from public.files where requirement_id = r.id and evidence_id is null and status = 'pending') then
    raise exception 'wait for your photos to finish uploading' using errcode = '55000', hint = 'upload_pending';
  end if;
  insert into public.evidence (org_id, requirement_id, membership_id, revision, body, request_key)
  values (r.org_id, r.id, private.my_membership_id(), coalesce(latest.revision, 0) + 1, p_body, p_request_key)
  returning * into ev;
  update public.files set evidence_id = ev.id
   where requirement_id = r.id and evidence_id is null and status = 'ready' and membership_id = ev.membership_id;
  update public.requirements set last_opened_at = now() where id = r.id;
  return jsonb_build_object('evidence_id', ev.id, 'revision', ev.revision, 'status', ev.status);
end $$;

-- ---------------------------------------------------------------------------
-- Housekeeping (server only): unfinished uploads and unreferenced objects
-- ---------------------------------------------------------------------------

-- Removes uploads that never finished (a day old) and photos never submitted (30 days old), then
-- lists stored objects no record points to, for the server to delete from storage.
create function public.storage_housekeeping() returns setof text
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.files where status <> 'ready' and created_at < now() - interval '1 day';
  delete from public.files where kind = 'evidence_photo' and evidence_id is null and created_at < now() - interval '30 days';
  return query
    select o.name from storage.objects o
    where o.bucket_id = 'academy-files' and o.created_at < now() - interval '1 day'
      and not exists (select 1 from public.files f where f.storage_path = o.name)
    limit 500;
end $$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on all functions in schema private from public;
grant execute on function private.my_membership(), private.is_member(uuid), private.is_admin(uuid),
  private.my_membership_id(), private.is_allowed_video(text), private.my_role(),
  private.audience_fits(public.content_audience, public.app_role), private.can_open_lesson(uuid)
  to authenticated, service_role;

do $$
declare f text;
begin
  foreach f in array array[
    'public.begin_lesson_file(uuid, text, text, int, text)',
    'public.begin_evidence_photo(uuid, text, text, int)',
    'public.delete_file(uuid)',
    'public.certificate(uuid)',
    'public.start_draft(uuid)',
    'public.version_problems(uuid)',
    'public.submit_evidence(uuid, text, uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

revoke all on function public.storage_housekeeping() from public, anon, authenticated;
grant execute on function public.storage_housekeeping() to service_role;
