-- Job applications tracker.
--
-- These rows are personal: they belong to one auth user and nothing else may
-- read them. Two independent guards, because a mistake in one must not expose
-- the other:
--   1. row level security, so a request only ever sees rows it owns;
--   2. no table privilege for the anon role at all, so even a policy written
--      wrong later cannot hand the public key a row.

create table if not exists public.applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  company text not null,
  company_domain text,
  role text,
  applied_at date not null,
  channel text not null default 'email',
  -- The sent message this row was read from, so a re-import updates instead of
  -- duplicating.
  source_email_id text,
  source_subject text,
  replied boolean not null default false,
  replied_at date,
  reply_kind text,
  -- What the company works in, and its stack. Inferred unless he edited it.
  field text,
  field_inferred boolean not null default true,
  stack text[] not null default '{}',
  stack_inferred boolean not null default true,
  stack_source text,
  notes text,
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists applications_owner_source_idx
  on public.applications (user_id, source_email_id)
  where source_email_id is not null;

create index if not exists applications_owner_applied_idx
  on public.applications (user_id, applied_at desc);

alter table public.applications enable row level security;

drop policy if exists "applications: owner reads" on public.applications;
create policy "applications: owner reads"
  on public.applications for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "applications: owner inserts" on public.applications;
create policy "applications: owner inserts"
  on public.applications for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "applications: owner updates" on public.applications;
create policy "applications: owner updates"
  on public.applications for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "applications: owner deletes" on public.applications;
create policy "applications: owner deletes"
  on public.applications for delete to authenticated
  using (auth.uid() = user_id);

-- The public key has no business here, policy or no policy.
revoke all on public.applications from anon;
grant select, insert, update, delete on public.applications to authenticated;

-- ---------------------------------------------------------------------------
-- One account, ever.
--
-- The app creates his account through /api/tracker/account, which refuses once
-- a user exists. This is the harder lock underneath it: even a direct call to
-- Supabase's sign-up endpoint cannot add a second account, and the first one
-- records the only address allowed after it.

create table if not exists public.tracker_config (
  id boolean primary key default true check (id),
  owner_email text not null,
  created_at timestamptz not null default now()
);

-- Nobody reads this from the client, in any role.
revoke all on public.tracker_config from anon, authenticated;

create or replace function public.tracker_gate_signup()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare allowed text;
begin
  select owner_email into allowed from public.tracker_config where id;
  if allowed is not null and lower(new.email) <> lower(allowed) then
    raise exception 'signups are closed';
  end if;
  return new;
end;
$$;

drop trigger if exists tracker_gate_signup on auth.users;
create trigger tracker_gate_signup
  before insert on auth.users
  for each row execute function public.tracker_gate_signup();

create or replace function public.tracker_remember_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.tracker_config (id, owner_email)
  values (true, lower(new.email))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists tracker_remember_owner on auth.users;
create trigger tracker_remember_owner
  after insert on auth.users
  for each row execute function public.tracker_remember_owner();

-- The ingest endpoint writes with the service key, so that role needs the
-- table privileges explicitly: Supabase does not hand them out by default.
grant select, insert, update, delete on public.applications to service_role;
grant select on public.tracker_config to service_role;
