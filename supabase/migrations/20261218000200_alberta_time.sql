-- Alberta stays on UTC-6 all year from 1 November 2026 (IANA tzdata 2026c). Before the
-- app learned this, "end of day" due dates after that date were saved with the old
-- winter offset (UTC-7), landing at 00:59:59 the next Calgary day. Move exactly those
-- back to 23:59:59 on the intended day. Other times are left alone.

update public.enrollments
set due_at = due_at - interval '1 hour'
where due_at >= timestamptz '2026-11-01 08:00:00+00'
  and (due_at at time zone 'America/Edmonton')::time = time '00:59:59';

update public.path_enrollments
set due_at = due_at - interval '1 hour'
where due_at >= timestamptz '2026-11-01 08:00:00+00'
  and (due_at at time zone 'America/Edmonton')::time = time '00:59:59';
