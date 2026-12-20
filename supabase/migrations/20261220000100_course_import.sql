-- Import a whole draft course from an uploaded Word template, in one transaction.
-- p_course: { title, description, pass_mark, lessons: [{ fields: {...save_lesson fields}, questions: [...] }] }
-- Reuses create_course / add_lesson / save_lesson so every rule (admin + aal2, field checks,
-- private answer keys) is the same as building the course by hand. Any error rolls back everything.
create function public.import_course(p_course jsonb) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  me public.memberships := private.my_membership();
  n int := coalesce(jsonb_array_length(case when jsonb_typeof(p_course -> 'lessons') = 'array' then p_course -> 'lessons' end), 0);
  c uuid;
  v uuid;
  l jsonb;
  lid uuid;
  stamp timestamptz;
begin
  if me.id is null then raise exception 'forbidden' using errcode = '42501', hint = 'forbidden'; end if;
  perform private.require_admin(me.org_id);
  if n = 0 or n > 60 then
    raise exception 'a course needs 1 to 60 lessons' using errcode = '22023', hint = 'import_lessons';
  end if;

  c := public.create_course(p_course ->> 'title');
  select id into v from public.course_versions where course_id = c and number = 1;
  update public.course_versions
     set description = left(coalesce(p_course ->> 'description', ''), 2000),
         pass_mark = coalesce((p_course ->> 'pass_mark')::int, 80)
   where id = v;

  for l in select value from jsonb_array_elements(p_course -> 'lessons') loop
    lid := public.add_lesson(v, l -> 'fields' ->> 'title');
    select updated_at into stamp from public.lessons where id = lid;
    perform public.save_lesson(lid, l -> 'fields', coalesce(l -> 'questions', '[]'::jsonb), stamp);
  end loop;

  perform private.audit(me.org_id, 'course.import', 'course', c, jsonb_build_object('lessons', n));
  return c;
end $$;

revoke all on function public.import_course(jsonb) from public, anon;
grant execute on function public.import_course(jsonb) to authenticated;
