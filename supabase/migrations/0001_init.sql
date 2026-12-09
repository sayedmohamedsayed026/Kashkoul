-- ============================================================================
-- Kashkoul — initial schema
--
-- Paste this whole file into Supabase → SQL Editor → Run.
-- It is written to run once on a fresh project, and to be harmless if you
-- run it again: every statement checks before it creates.
--
-- What it does:
--   1. the entries table (one row per note)
--   2. indexes for the two queries the site actually runs
--   3. triggers that keep updated_at current and stamp published_at
--   4. row level security: the public may read published rows, nothing else
--   5. grants: the public key reads published rows, service_role does the writing
-- ============================================================================

-- 1. the table --------------------------------------------------------------

create table if not exists public.entries (
  id            uuid        primary key default gen_random_uuid(),
  slug          text        not null unique,
  title         text        not null,
  source_url    text,
  source_type   text        not null default 'other'
                            check (source_type in ('video', 'course', 'article', 'book', 'other')),
  summary       text        not null,
  points        jsonb       not null default '[]'::jsonb
                            check (jsonb_typeof(points) = 'array'),
  terms         jsonb       not null default '[]'::jsonb
                            check (jsonb_typeof(terms) = 'array'),
  code          text,
  tags          text[]      not null default '{}',
  takeaway      text        not null,
  status        text        not null default 'draft'
                            check (status in ('draft', 'published')),
  published_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

comment on table public.entries is
  'One learning note. Written from outside the app with the service role key; the site only reads.';
comment on column public.entries.points is
  'Array of strings: one idea per point.';
comment on column public.entries.terms is
  'Array of {"term": string, "meaning": string}.';
comment on column public.entries.takeaway is
  'The single line to remember if you come back in a month.';

-- 2. indexes ----------------------------------------------------------------
-- The home page and every tag page read: published only, newest first.

create index if not exists entries_published_at_idx
  on public.entries (published_at desc)
  where status = 'published';

-- Tag pages filter with `tags @> array['x']`, which needs GIN.
create index if not exists entries_tags_idx
  on public.entries using gin (tags);

-- 3. triggers ---------------------------------------------------------------

create or replace function public.entries_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists entries_touch_updated_at on public.entries;
create trigger entries_touch_updated_at
  before update on public.entries
  for each row
  execute function public.entries_touch_updated_at();

-- An entry inserted with status = 'published' and no date gets today's date,
-- so the app never has to send published_at itself.
create or replace function public.entries_stamp_published_at()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'published' and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists entries_stamp_published_at on public.entries;
create trigger entries_stamp_published_at
  before insert or update on public.entries
  for each row
  execute function public.entries_stamp_published_at();

-- 4. row level security -----------------------------------------------------

alter table public.entries enable row level security;

-- Everyone (anon key included) sees published entries, and only those.
drop policy if exists "published entries are readable" on public.entries;
create policy "published entries are readable"
  on public.entries
  for select
  to anon, authenticated
  using (status = 'published');

-- No insert, update or delete policy exists for anon or authenticated on
-- purpose: with RLS on, that means the public key cannot write at all.
-- The service_role key bypasses RLS and is the only thing that writes.

revoke all on public.entries from anon, authenticated;
grant select on public.entries to anon, authenticated;

-- The service_role key is the only thing that writes entries, and on this
-- project the default privileges did not cover service_role, so it had no
-- privileges at all (42501 on select and on insert). Grant them here:
-- service_role bypasses RLS, so it needs grants and no policy.
grant usage on schema public to service_role;
grant select, insert, update, delete on public.entries to service_role;
