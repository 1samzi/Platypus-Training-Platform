-- Quote library (RC-4, D-050): a large set of quotes and verses the app draws from by itself,
-- one per Calgary day, so admins no longer have to write daily cards.

alter table public.daily_entries
  add column in_library boolean not null default false,
  -- Faith wording outside the verse itself. People who hide verses get another quote instead.
  -- Computed, so it stays right when an admin edits the text.
  add column faith_based boolean generated always as (
    (quote || ' ' || action) ~* '\m(god|jesus|christ|lord|yahweh|pray(er|ers|ing)?|faith|heaven(ly)?|holy|bless(ed|ing|ings)?|grace|souls?|scriptures?|bible|gospel|worship)\M'
  ) stored,
  add constraint daily_library_undated check (not in_library or local_date is null);

create index daily_entries_library on public.daily_entries (org_id) where in_library;

-- Loading the library writes one history line, not hundreds.
create or replace function private.audit_content() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  rec record;
  kind text := case tg_table_name when 'resources' then 'resource' when 'daily_entries' then 'daily' else 'shelf' end;
begin
  if tg_op = 'INSERT' and tg_table_name = 'daily_entries' and (to_jsonb(new) ->> 'in_library')::boolean then
    return null;
  end if;
  if tg_op = 'DELETE' then rec := old; else rec := new; end if;
  perform private.audit(rec.org_id, kind || '.' || lower(tg_op), kind, rec.id,
    case when tg_op = 'DELETE' then '{}'::jsonb
         else jsonb_build_object('status', to_jsonb(new) ->> 'status') end);
  return null;
end $$;

-- The card for a day: a dated card, else the library's draw, else the older hand-made rotation.
--
-- The library is shuffled anew each time it has been used up (365 quotes: about once a year), and
-- the day decides the place in the shuffle. So it looks random, everyone sees the same quote all
-- day, and nothing repeats until every quote has had its turn. A quote that is off, or not suited
-- to this reader, is replaced for that day only; every other day keeps its quote.
drop function private.pick_daily(uuid, public.app_role, date);
create function private.pick_daily(p_org uuid, p_role public.app_role, p_date date, p_hide_faith boolean default false)
returns public.daily_entries
language plpgsql stable security definer set search_path = ''
as $$
declare
  d public.daily_entries;
  n int;
  day int := p_date - date '2000-01-01';
  picked uuid;
begin
  select * into d from public.daily_entries
  where org_id = p_org and status = 'published' and local_date = p_date
    and private.audience_fits(audience, p_role)
  order by (audience = 'everyone'), id
  limit 1;
  if d.id is not null then return d; end if;

  select count(*) into n from public.daily_entries where org_id = p_org and in_library;
  if n > 0 then
    select x.id into picked
    from (
      select e.id, e.status, e.audience, e.faith_based,
             row_number() over (order by md5((day / n)::text || ':' || e.id::text)) - 1 as place
      from public.daily_entries e
      where e.org_id = p_org and e.in_library
    ) x
    where x.status = 'published' and private.audience_fits(x.audience, p_role)
      and not (p_hide_faith and x.faith_based)
    order by (x.place = day % n) desc, md5(day::text || ':' || x.id::text)
    limit 1;
    if picked is not null then
      select * into d from public.daily_entries where id = picked;
      return d;
    end if;
  end if;

  select count(*) into n from public.daily_entries
  where org_id = p_org and status = 'published' and local_date is null and not in_library
    and private.audience_fits(audience, p_role);
  if n = 0 then return null; end if;

  select * into d from public.daily_entries
  where org_id = p_org and status = 'published' and local_date is null and not in_library
    and private.audience_fits(audience, p_role)
  order by position, created_at, id
  offset (day % n)
  limit 1;
  return d;
end $$;
revoke all on function private.pick_daily(uuid, public.app_role, date, boolean) from public, anon, authenticated;

create or replace function public.daily_card(p_at timestamptz default null) returns jsonb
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
  return private.daily_json(private.pick_daily(m.org_id, m.role, day, not show), show, day);
end $$;

-- Loads quotes from the owner's file (service role only). All or nothing; safe to run again:
-- quotes already loaded are left alone, including any admin edits.
create function public.import_quote_library(p_org uuid, p_quotes jsonb, p_source text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  created int;
  total int := coalesce(jsonb_array_length(case when jsonb_typeof(p_quotes) = 'array' then p_quotes end), 0);
begin
  if not exists (select 1 from public.organizations where id = p_org) then
    raise exception 'unknown organization' using errcode = '22023', hint = 'invalid';
  end if;
  if total = 0 or total > 900 then
    raise exception 'expected 1 to 900 quotes' using errcode = '22023', hint = 'invalid';
  end if;
  insert into public.daily_entries
    (org_id, in_library, theme, quote, verse_reference, verse_text, translation, verse_source, verse_permission, status, seed_code)
  select p_org, true, q ->> 'theme', q ->> 'quote', q ->> 'verse_reference', q ->> 'verse_text', q ->> 'translation',
         p_source, 'granted', 'published', q ->> 'code'
  from jsonb_array_elements(p_quotes) q
  on conflict (org_id, seed_code) where seed_code is not null do nothing;
  get diagnostics created = row_count;
  if created > 0 then
    perform private.audit(p_org, 'daily.import', 'daily', null, jsonb_build_object('quotes', created));
  end if;
  return jsonb_build_object('created', created, 'skipped', total - created);
end $$;
revoke all on function public.import_quote_library(uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.import_quote_library(uuid, jsonb, text) to service_role;
