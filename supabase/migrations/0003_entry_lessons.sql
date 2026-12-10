-- ============================================================================
-- Kashkoul — an entry can be divided into lessons, topics and subtopics.
--
-- Paste this whole file into Supabase → SQL Editor → Run. It is written to be
-- harmless if you run it twice: every statement checks before it creates.
--
-- One table, not three. The three levels carry the same thing (a title, a body,
-- a few points, optional code, a position), and the page builds the whole tree
-- from one ordered read. `kind` plus the parent pointer is what makes the
-- shape, and a trigger keeps the two honest so a topic can never hang off a
-- topic by mistake.
--
-- Entries written before this file keep working untouched: an entry with no
-- rows here renders exactly as it does today, as one flat note.
-- ============================================================================

-- 1. the table --------------------------------------------------------------

create table if not exists public.entry_nodes (
  id          uuid        primary key default gen_random_uuid(),
  entry_id    uuid        not null references public.entries (id) on delete cascade,
  parent_id   uuid        references public.entry_nodes (id) on delete cascade,
  kind        text        not null check (kind in ('lesson', 'topic', 'subtopic')),
  position    integer     not null default 0,
  slug        text        not null,
  title       text        not null,
  body        text        not null default '',
  points      jsonb       not null default '[]'::jsonb
                          check (jsonb_typeof(points) = 'array'),
  code        text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

comment on table public.entry_nodes is
  'The parts of one entry: lessons at the top, each holding topics, each holding subtopics.';
comment on column public.entry_nodes.slug is
  'Unique inside the entry, and the page anchor: /n/<entry>#<slug> jumps straight to this part.';
comment on column public.entry_nodes.body is
  'Plain text. Blank lines separate paragraphs, lines starting with "- " become a list, **bold** and `code` render inline.';

-- 2. indexes ----------------------------------------------------------------

-- One slug per entry, so a link can never point at two headings at once.
create unique index if not exists entry_nodes_slug_idx
  on public.entry_nodes (entry_id, slug);

-- The page reads every node of one entry, ordered.
create index if not exists entry_nodes_tree_idx
  on public.entry_nodes (entry_id, kind, position);

-- 3. keep the shape honest --------------------------------------------------

create or replace function public.entry_nodes_guard()
returns trigger
language plpgsql
as $$
declare
  parent_kind text;
  parent_entry uuid;
begin
  if new.kind = 'lesson' then
    if new.parent_id is not null then
      raise exception 'a lesson sits at the top of an entry and has no parent';
    end if;
  else
    if new.parent_id is null then
      raise exception 'a % needs a parent', new.kind;
    end if;
    select kind, entry_id into parent_kind, parent_entry
      from public.entry_nodes where id = new.parent_id;
    if parent_kind is null then
      raise exception 'parent % does not exist', new.parent_id;
    end if;
    if parent_entry <> new.entry_id then
      raise exception 'parent belongs to a different entry';
    end if;
    if new.kind = 'topic' and parent_kind <> 'lesson' then
      raise exception 'a topic sits under a lesson, not a %', parent_kind;
    end if;
    if new.kind = 'subtopic' and parent_kind <> 'topic' then
      raise exception 'a subtopic sits under a topic, not a %', parent_kind;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists entry_nodes_guard on public.entry_nodes;
create trigger entry_nodes_guard
  before insert or update on public.entry_nodes
  for each row
  execute function public.entry_nodes_guard();

-- updated_at, with the trigger function the entries table already has.
drop trigger if exists entry_nodes_touch_updated_at on public.entry_nodes;
create trigger entry_nodes_touch_updated_at
  before update on public.entry_nodes
  for each row
  execute function public.entries_touch_updated_at();

-- 4. row level security -----------------------------------------------------

alter table public.entry_nodes enable row level security;

-- The parts of a published entry are as public as the entry itself, and the
-- parts of a draft are as private as the draft.
drop policy if exists "parts of published entries are readable" on public.entry_nodes;
create policy "parts of published entries are readable"
  on public.entry_nodes
  for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.entries e
      where e.id = entry_nodes.entry_id and e.status = 'published'
    )
  );

revoke all on public.entry_nodes from anon, authenticated;
grant select on public.entry_nodes to anon, authenticated;

-- 5. grants -----------------------------------------------------------------

grant usage on schema public to service_role;
grant select, insert, update, delete on public.entry_nodes to service_role;

-- The tracker's grants live at the end of 0002, and that block is easy to miss
-- when 0002 was pasted from an older copy. Re-applying them here costs nothing
-- and means one paste fixes both tables.
do $$
begin
  if to_regclass('public.applications') is not null then
    execute 'grant select, insert, update, delete on public.applications to service_role';
  end if;
  if to_regclass('public.tracker_config') is not null then
    execute 'grant select on public.tracker_config to service_role';
  end if;
end;
$$;
