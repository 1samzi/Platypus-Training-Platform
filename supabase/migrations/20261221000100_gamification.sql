-- Milestone 6: XP, streaks, badges and cohort leaderboards (DECISIONS.md RC-3, D-042..D-046).
--
-- Everything is computed on the server from real training records (completions, quiz attempts,
-- sign-offs, clearances), so nothing can be claimed from the browser. Learners see their own
-- numbers; the leaderboard shows only name, role, XP and badge count, and only within a cohort
-- the learner belongs to.

-- ---------------------------------------------------------------------------
-- XP settings: per course and per path. NULL means "automatic".
-- ---------------------------------------------------------------------------

alter table public.courses add column xp int check (xp between 0 and 5000);
alter table public.paths add column xp int check (xp between 0 and 5000);
grant update (xp) on public.courses to authenticated;
grant update (xp) on public.paths to authenticated;

-- Automatic course XP: 10 per lesson minute in that version, rounded to 50, at least 50.
create function private.auto_course_xp(p_version uuid) returns int
language sql stable security definer set search_path = ''
as $$
  select greatest(50, (round(coalesce(sum(l.minutes), 0) * 10 / 50.0) * 50)::int)
  from public.lessons l where l.course_version_id = p_version
$$;

create function private.course_xp(p_course uuid, p_version uuid) returns int
language sql stable security definer set search_path = ''
as $$
  select coalesce((select xp from public.courses where id = p_course), private.auto_course_xp(p_version))
$$;

-- Bonus for finishing a whole path: 250 unless the admin sets another amount.
create function private.path_xp(p_path uuid) returns int
language sql stable security definer set search_path = ''
as $$
  select coalesce((select xp from public.paths where id = p_path), 250)
$$;

-- Admin views: automatic XP shown next to the setting.
create function public.course_auto_xp(p_course uuid) returns int
language sql stable security definer set search_path = ''
as $$
  select private.auto_course_xp(v.id)
  from public.course_versions v join public.courses c on c.id = v.course_id
  where v.course_id = p_course and private.is_admin(c.org_id)
  order by (v.status = 'draft') desc, v.number desc
  limit 1
$$;

-- ---------------------------------------------------------------------------
-- Activity days (for streaks): one row per learner per local calendar day with training activity.
-- ---------------------------------------------------------------------------

create table public.activity_days (
  org_id        uuid not null,
  membership_id uuid not null,
  day           date not null,
  primary key (membership_id, day),
  foreign key (org_id, membership_id) references public.memberships (org_id, id) on delete cascade
);
alter table public.activity_days enable row level security;
revoke all on public.activity_days from anon, authenticated;
grant select on public.activity_days to authenticated;
create policy activity_read on public.activity_days for select to authenticated
  using (membership_id = private.my_membership_id() or private.is_admin(org_id));

create function private.record_activity(p_org uuid, p_member uuid, p_at timestamptz) returns void
language sql security definer set search_path = ''
as $$
  insert into public.activity_days (org_id, membership_id, day)
  values (p_org, p_member, private.local_date(p_org, p_at))
  on conflict do nothing
$$;

-- Only the learner's own actions count (an admin approving a sign-off is not the learner training).
create function private.requirement_activity() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare who uuid := private.my_membership_id();
begin
  if who is null then return new; end if;
  if new.last_opened_at is distinct from old.last_opened_at
     or new.acknowledged_at is distinct from old.acknowledged_at
     or new.practice_done_at is distinct from old.practice_done_at
     or new.quiz_passed_at is distinct from old.quiz_passed_at
     or new.position_seconds is distinct from old.position_seconds then
    if exists (select 1 from public.enrollments e where e.id = new.enrollment_id and e.membership_id = who) then
      perform private.record_activity(new.org_id, who, now());
    end if;
  end if;
  return new;
end $$;
create trigger requirements_activity after update on public.requirements
  for each row execute function private.requirement_activity();

create function private.own_activity() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.membership_id = private.my_membership_id() then
    perform private.record_activity(new.org_id, new.membership_id, now());
  end if;
  return new;
end $$;
create trigger attempts_activity after insert on public.attempts
  for each row execute function private.own_activity();
create trigger evidence_activity after insert on public.evidence
  for each row execute function private.own_activity();

-- Backfill from existing records.
insert into public.activity_days (org_id, membership_id, day)
select distinct e.org_id, e.membership_id, private.local_date(e.org_id, t.at)
from public.requirements r
join public.enrollments e on e.id = r.enrollment_id
cross join lateral (values (r.last_opened_at), (r.acknowledged_at), (r.practice_done_at), (r.quiz_passed_at)) t(at)
where t.at is not null
on conflict do nothing;
insert into public.activity_days (org_id, membership_id, day)
select distinct org_id, membership_id, private.local_date(org_id, submitted_at) from public.attempts
on conflict do nothing;
insert into public.activity_days (org_id, membership_id, day)
select distinct org_id, membership_id, private.local_date(org_id, submitted_at) from public.evidence
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Badges
-- ---------------------------------------------------------------------------

create function private.badge_catalog() returns table (code text, name text, description text, sort int)
language sql immutable set search_path = ''
as $$
  values
    ('first_lesson', 'First Squeegee',     'Finish your first lesson.',                     1),
    ('spotless',     'Spotless',           'Score 100% on a quiz on the first try.',        2),
    ('first_course', 'Clean Sweep',        'Clear your first course.',                      3),
    ('streak_3',     'On a Roll',          'Train three days in a row.',                    4),
    ('signed_off',   'Signed Off',         'Get a practical signed off.',                   5),
    ('streak_7',     'Streak-Free Shine',  'Train seven days in a row.',                    6),
    ('ahead',        'Ahead of Schedule',  'Finish an assignment before its due date.',     7),
    ('xp_1000',      'High Rise',          'Earn 1,000 XP.',                                8),
    ('field_ready',  'Field Ready',        'Get certified for field work.',                 9)
$$;

-- Everything a learner's game view needs, as JSON. Callers check who may see it.
create function private.gamification(p_member uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  m public.memberships;
  today date;
  v_streak int := 0;
  v_best int := 0;
  s3 date;
  s7 date;
  v_xp int;
  xp1000 timestamptz;
  v_course_xp jsonb;
  v_path_xp jsonb;
  earned jsonb;
begin
  select * into m from public.memberships where id = p_member;
  if m.id is null then return null; end if;
  today := private.local_date(m.org_id, now());

  -- Runs of consecutive days (gaps and islands).
  with d as (
    select day, day - (row_number() over (order by day))::int as grp
    from public.activity_days where membership_id = m.id
  ), runs as (
    select min(day) as s, max(day) as e, count(*)::int as n from d group by grp
  )
  select coalesce(max(n) filter (where e >= today - 1), 0),
         coalesce(max(n), 0),
         min(s + 2) filter (where n >= 3),
         min(s + 6) filter (where n >= 7)
    into v_streak, v_best, s3, s7
  from runs;

  -- XP events: finished courses and finished paths.
  with ev as (
    select 'course' as kind, e.id, e.completed_at as at, private.course_xp(e.course_id, e.course_version_id) as xp
    from public.enrollments e where e.membership_id = m.id
    union all
    select 'path', pe.id, pe.completed_at, private.path_xp(pe.path_id)
    from public.path_enrollments pe where pe.membership_id = m.id
  ), run as (
    select at, sum(xp) over (order by at, id) as total from ev where at is not null
  )
  select coalesce((select sum(xp) from ev where at is not null), 0),
         (select min(at) from run where total >= 1000),
         coalesce((select jsonb_object_agg(id, xp) from ev where kind = 'course'), '{}'::jsonb),
         coalesce((select jsonb_object_agg(id, xp) from ev where kind = 'path'), '{}'::jsonb)
    into v_xp, xp1000, v_course_xp, v_path_xp;

  with e as (
    select 'first_lesson' as code, (select min(r.completed_at) from public.requirements r
        join public.enrollments en on en.id = r.enrollment_id where en.membership_id = m.id) as at
    union all
    select 'spotless', (select min(a.submitted_at) from public.attempts a
        where a.membership_id = m.id and a.score_points = a.max_points
          and not exists (select 1 from public.attempts b where b.requirement_id = a.requirement_id
                            and (b.submitted_at, b.id) < (a.submitted_at, a.id)))
    union all
    select 'first_course', (select min(completed_at) from public.enrollments where membership_id = m.id)
    union all
    select 'streak_3', (s3 + time '12:00') at time zone 'Etc/GMT+6'
    union all
    select 'signed_off', (select min(r.approved_at) from public.requirements r
        join public.enrollments en on en.id = r.enrollment_id where en.membership_id = m.id)
    union all
    select 'streak_7', (s7 + time '12:00') at time zone 'Etc/GMT+6'
    union all
    select 'ahead', (select min(at) from (
        select completed_at as at from public.enrollments
          where membership_id = m.id and due_at is not null and completed_at <= due_at
        union all
        select completed_at from public.path_enrollments
          where membership_id = m.id and due_at is not null and completed_at <= due_at) x)
    union all
    select 'xp_1000', xp1000
    union all
    select 'field_ready', (select min(granted_at) from public.clearances where membership_id = m.id and revoked_at is null)
  )
  select coalesce(jsonb_agg(jsonb_build_object('code', c.code, 'name', c.name, 'description', c.description,
                                               'earned_at', e.at) order by c.sort), '[]'::jsonb)
    into earned
  from private.badge_catalog() c join e on e.code = c.code;

  return jsonb_build_object(
    'xp', v_xp,
    'streak', v_streak,
    'best_streak', v_best,
    'courses_cleared', (select count(*) from public.enrollments where membership_id = m.id and completed_at is not null),
    'courses_total', (select count(*) from public.enrollments where membership_id = m.id),
    'course_xp', v_course_xp,
    'path_xp', v_path_xp,
    'badges', earned
  );
end $$;

create function public.my_gamification() returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare m public.memberships := private.my_membership();
begin
  if m.id is null or m.role = 'admin' then return null; end if;
  return private.gamification(m.id);
end $$;

create function public.member_gamification(p_member uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare org uuid := (select org_id from public.memberships where id = p_member);
begin
  if org is null or not private.is_admin(org) then return null; end if;
  return private.gamification(p_member);
end $$;

-- In-app notice the first time each badge shows up as earned.
alter type public.notification_kind add value if not exists 'badge';

create function public.sync_badges() returns void
language plpgsql security definer set search_path = ''
as $$
declare
  m public.memberships := private.my_membership();
  g jsonb;
begin
  if m.id is null or m.role = 'admin' then return; end if;
  g := private.gamification(m.id);
  insert into public.notifications (org_id, membership_id, kind, title, body, link, dedupe_key, created_at)
  select m.org_id, m.id, 'badge', 'Badge earned: ' || (b ->> 'name'), b ->> 'description', '/progress',
         'badge:' || (b ->> 'code'), least(now(), (b ->> 'earned_at')::timestamptz)
  from jsonb_array_elements(g -> 'badges') b
  where b ->> 'earned_at' is not null
  on conflict (membership_id, dedupe_key) do nothing;
end $$;

-- ---------------------------------------------------------------------------
-- Cohort leaderboard
-- Learners: only cohorts they belong to; rows carry name, role, XP and badge count, no ids or emails.
-- Admins: any cohort in their organization, with member ids for linking to the person page.
-- ---------------------------------------------------------------------------

create function public.cohort_leaderboard(p_cohort uuid default null) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  m public.memberships := private.my_membership();
  is_admin boolean;
  c public.cohorts;
  choices jsonb;
  rows jsonb;
begin
  if m.id is null then return null; end if;
  is_admin := private.is_admin(m.org_id);
  if m.role = 'admin' and not is_admin then return null; end if; -- admin without two-step verification

  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'label', x.label) order by x.start_date desc nulls last, x.label), '[]'::jsonb)
    into choices
  from public.cohorts x
  where x.org_id = m.org_id
    and (is_admin or exists (select 1 from public.cohort_members cm where cm.cohort_id = x.id and cm.membership_id = m.id));

  select * into c from public.cohorts x
  where x.org_id = m.org_id
    and (is_admin or exists (select 1 from public.cohort_members cm where cm.cohort_id = x.id and cm.membership_id = m.id))
    and (p_cohort is null or x.id = p_cohort)
  order by x.start_date desc nulls last, x.label
  limit 1;
  if c.id is null then
    return jsonb_build_object('cohort', null, 'cohorts', choices, 'rows', '[]'::jsonb);
  end if;

  with people as (
    select mm.id, mm.display_name, mm.role, private.gamification(mm.id) as g
    from public.cohort_members cm
    join public.memberships mm on mm.id = cm.membership_id
    where cm.cohort_id = c.id and mm.active and mm.role <> 'admin'
  ), scored as (
    select p.*, (g ->> 'xp')::int as xp,
           (select count(*) from jsonb_array_elements(g -> 'badges') b where b ->> 'earned_at' is not null)::int as badges
    from people p
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'rank', rk, 'name', display_name, 'role', role, 'xp', xp, 'badges', badges,
           'streak', (g ->> 'streak')::int, 'is_me', id = m.id,
           'member_id', case when is_admin then id end)
         order by rk, display_name), '[]'::jsonb)
    into rows
  from (select s.*, rank() over (order by xp desc, badges desc) as rk from scored s) r;

  return jsonb_build_object('cohort', jsonb_build_object('id', c.id, 'label', c.label), 'cohorts', choices, 'rows', rows);
end $$;

revoke all on function private.auto_course_xp(uuid), private.course_xp(uuid, uuid), private.path_xp(uuid),
  private.record_activity(uuid, uuid, timestamptz), private.gamification(uuid), private.badge_catalog() from public;
revoke all on function public.course_auto_xp(uuid), public.my_gamification(), public.member_gamification(uuid),
  public.sync_badges(), public.cohort_leaderboard(uuid) from public, anon;
grant execute on function public.course_auto_xp(uuid), public.my_gamification(), public.member_gamification(uuid),
  public.sync_badges(), public.cohort_leaderboard(uuid) to authenticated;
