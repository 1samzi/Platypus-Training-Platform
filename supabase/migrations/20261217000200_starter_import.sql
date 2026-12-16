-- Platypus Academy · optional starter-template import (DECISIONS.md D-011 / RC-1)
--
-- Called only by the server-side import script with the secret key. Everything happens in one
-- transaction: any invalid row aborts the whole import. Courses and paths are created as drafts
-- for an admin to review and publish. Existing seed codes are skipped, so re-running an identical
-- import creates nothing new and never overwrites admin edits.
--
-- p_modules: [{ id, audience, order, title, objective, reading, practice, question, options[],
--               correct_index, explanation, required, review[], minutes, requires_company_procedure }]

create function public.import_starter_template(p_org uuid, p_modules jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  m jsonb;
  course_id uuid;
  version_id uuid;
  lesson_id uuid;
  question_id uuid;
  created int := 0;
  skipped int := 0;
  paths_created int := 0;
  n int;
  spec record;
  path_id uuid;
  pv uuid;
  prev uuid;
  item uuid;
  pos int;
begin
  if not exists (select 1 from public.organizations where id = p_org) then
    raise exception 'unknown organization' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p_modules) <> 'array' or jsonb_array_length(p_modules) = 0 then
    raise exception 'modules must be a non-empty array' using errcode = '22023';
  end if;

  -- Validate everything before writing anything.
  for m in select * from jsonb_array_elements(p_modules) loop
    if coalesce(m ->> 'id', '') !~ '^[A-Za-z0-9_-]{1,32}$' then
      raise exception 'invalid module id: %', m ->> 'id' using errcode = '22023';
    end if;
    if coalesce(m ->> 'audience', '') not in ('Everyone', 'Sales', 'Technician') then
      raise exception 'unknown audience "%" for %', m ->> 'audience', m ->> 'id' using errcode = '22023';
    end if;
    if jsonb_typeof(m -> 'options') <> 'array' or jsonb_array_length(m -> 'options') not between 2 and 6 then
      raise exception 'module % needs 2–6 options', m ->> 'id' using errcode = '22023';
    end if;
    n := (m ->> 'correct_index')::int;
    if n is null or n < 0 or n >= jsonb_array_length(m -> 'options') then
      raise exception 'missing or invalid answer key for %', m ->> 'id' using errcode = '22023';
    end if;
    if coalesce(length(trim(m ->> 'title')), 0) = 0 or coalesce(length(trim(m ->> 'question')), 0) = 0 then
      raise exception 'module % needs a title and a question', m ->> 'id' using errcode = '22023';
    end if;
  end loop;
  if (select count(distinct x ->> 'id') from jsonb_array_elements(p_modules) x) <> jsonb_array_length(p_modules) then
    raise exception 'duplicate module codes' using errcode = '22023';
  end if;

  for m in
    select x from jsonb_array_elements(p_modules) x
    order by case x ->> 'audience' when 'Everyone' then 0 else 1 end, (x ->> 'order')::int, x ->> 'id'
  loop
    if exists (select 1 from public.courses c where c.org_id = p_org and c.seed_code = m ->> 'id') then
      skipped := skipped + 1;
      continue;
    end if;
    insert into public.courses (org_id, title, seed_code)
    values (p_org, format('%s %s', m ->> 'id', m ->> 'title'), m ->> 'id')
    returning id into course_id;
    insert into public.course_versions (org_id, course_id, number, title, description)
    values (p_org, course_id, 1, format('%s %s', m ->> 'id', m ->> 'title'),
            case when coalesce((m ->> 'requires_company_procedure')::boolean, false)
                 then 'Starter draft. Attach the approved company procedures and observed skill checklist before publishing.'
                 else 'Starter draft. Review the wording before publishing.' end)
    returning id into version_id;
    insert into public.lessons (org_id, course_version_id, position, title, objective, minutes, body, require_ack,
                                practice_prompt, require_practice, required, require_approval, rubric)
    values (
      p_org, version_id, 0, m ->> 'title', left(coalesce(m ->> 'objective', ''), 500),
      greatest(1, least(240, coalesce((m ->> 'minutes')::int, 5))),
      coalesce(m ->> 'reading', ''), true,
      coalesce(m ->> 'practice', ''), length(trim(coalesce(m ->> 'practice', ''))) > 0,
      coalesce((m ->> 'required')::boolean, true),
      jsonb_array_length(coalesce(m -> 'review', '[]'::jsonb)) > 0,
      (select coalesce(jsonb_agg(jsonb_build_object('id', 'r' || ord, 'text', t) order by ord), '[]'::jsonb)
         from jsonb_array_elements_text(coalesce(m -> 'review', '[]'::jsonb)) with ordinality as r(t, ord))
    )
    returning id into lesson_id;
    -- Stable option IDs (a, b, c…) assigned in file order; the key resolves to an ID here.
    insert into public.questions (org_id, lesson_id, position, prompt, options, points)
    values (p_org, lesson_id, 0, m ->> 'question',
      (select jsonb_agg(jsonb_build_object('id', chr(96 + ord::int), 'text', t) order by ord)
         from jsonb_array_elements_text(m -> 'options') with ordinality as o(t, ord)),
      1)
    returning id into question_id;
    insert into public.question_keys (question_id, org_id, correct_option_id, explanation)
    values (question_id, p_org, chr(97 + (m ->> 'correct_index')::int), left(coalesce(m ->> 'explanation', ''), 2000));
    created := created + 1;
  end loop;

  -- Draft paths: shared modules first, then the role's modules, sequential unlocking.
  for spec in select * from (values
      ('SALES', 'Sales onboarding', 'Sales'),
      ('TECH', 'Technician onboarding', 'Technician')) as t(code, title, audience)
  loop
    continue when exists (select 1 from public.paths where org_id = p_org and seed_code = spec.code);
    continue when not exists (
      select 1 from jsonb_array_elements(p_modules) x where x ->> 'audience' = spec.audience);
    insert into public.paths (org_id, title, seed_code) values (p_org, spec.title, spec.code) returning id into path_id;
    insert into public.path_versions (org_id, path_id, number, title, description)
    values (p_org, path_id, 1, spec.title, 'Starter draft from the template. Adjust order, prerequisites and due dates, then publish.')
    returning id into pv;
    prev := null;
    pos := 0;
    for course_id in
      select c.id from jsonb_array_elements(p_modules) x
      join public.courses c on c.org_id = p_org and c.seed_code = x ->> 'id'
      where x ->> 'audience' in ('Everyone', spec.audience)
      order by case x ->> 'audience' when 'Everyone' then 0 else 1 end, (x ->> 'order')::int, x ->> 'id'
    loop
      insert into public.path_items (org_id, path_version_id, course_id, position, required)
      values (p_org, pv, course_id, pos, true) returning id into item;
      if prev is not null then
        insert into public.path_item_prereqs (org_id, item_id, requires_item_id) values (p_org, item, prev);
      end if;
      prev := item;
      pos := pos + 1;
    end loop;
    paths_created := paths_created + 1;
  end loop;

  insert into public.audit_events (org_id, actor_user, action, target_type, target_id, details)
  values (p_org, null, 'template.import', 'organization', p_org,
          jsonb_build_object('created', created, 'skipped', skipped, 'paths', paths_created));
  return jsonb_build_object('courses_created', created, 'courses_skipped', skipped, 'paths_created', paths_created);
end $$;

revoke all on function public.import_starter_template(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.import_starter_template(uuid, jsonb) to service_role;
