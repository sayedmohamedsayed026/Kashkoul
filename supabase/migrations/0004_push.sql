-- ============================================================================
-- Kashkoul — push notifications.
--
-- Paste this whole file into Supabase → SQL Editor → Run. Like 0001 and 0003
-- it is written to be harmless if you run it twice: every statement checks
-- before it creates.
--
-- What it does:
--   1. push_subscriptions: one row per device that said yes. It lives in the
--      database, not in a file on the server, so a redeploy never loses it.
--   2. push_config: the few values the sender needs and no one else may read
--      (the app's own address, the secret the database uses when it calls the
--      app, the Gmail refresh token, the list of solutions already announced).
--   3. push_log: what was sent and when, so a daily job cannot send twice and
--      a wrong notification can be looked up instead of guessed at.
--   4. the trigger that makes "something new was added" real: the moment a row
--      in entries becomes published, the database itself calls the app.
--
-- Nothing here is readable by the public key: these tables are server-side
-- only, the same rule the tracker's tables follow.
-- ============================================================================

-- 0. the extension the trigger uses to make an HTTP call ---------------------
-- pg_net is the async HTTP client Supabase ships. On a project where it is not
-- enabled, the trigger below still works: it swallows the error and the entry
-- is written exactly as before.

-- No schema clause: pg_net installs itself into its own schema, and the
-- trigger below looks that schema up instead of assuming a name.
create extension if not exists pg_net;

-- 1. the tables --------------------------------------------------------------

create table if not exists public.push_subscriptions (
  id            uuid        primary key default gen_random_uuid(),
  -- The push service URL for this device. One device, one row.
  endpoint      text        not null unique,
  p256dh        text        not null,
  auth          text        not null,
  label         text,
  user_agent    text,
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  -- Filled when the push service says the subscription is gone (404 / 410);
  -- the row is deleted then, this only exists so a failure is visible first.
  failed_at     timestamptz,
  last_error    text
);

comment on table public.push_subscriptions is
  'One row per browser/phone that enabled notifications. Written by /api/push/subscribe, read by the sender.';

create table if not exists public.push_config (
  key         text        primary key,
  value       text,
  updated_at  timestamptz not null default now()
);

comment on table public.push_config is
  'Server-side values for the notification jobs: the app URL, the webhook secret, the Gmail refresh token, what was already announced.';

create table if not exists public.push_log (
  id          uuid        primary key default gen_random_uuid(),
  kind        text        not null,
  title       text        not null,
  body        text        not null default '',
  detail      text,
  -- What the message was about (an entry slug, a date), so a repeated run can
  -- recognise work it already did.
  dedupe_key  text,
  sent        integer     not null default 0,
  removed     integer     not null default 0,
  failed      integer     not null default 0,
  created_at  timestamptz not null default now()
);

create index if not exists push_log_dedupe_idx
  on public.push_log (kind, dedupe_key, created_at desc);

-- 2. row level security ------------------------------------------------------
-- No policy at all, for any role but service_role: the public key cannot even
-- see that these tables exist.

alter table public.push_subscriptions enable row level security;
alter table public.push_config        enable row level security;
alter table public.push_log           enable row level security;

revoke all on public.push_subscriptions from anon, authenticated;
revoke all on public.push_config        from anon, authenticated;
revoke all on public.push_log           from anon, authenticated;

grant select, insert, update, delete on public.push_subscriptions to service_role;
grant select, insert, update, delete on public.push_config        to service_role;
grant select, insert, update, delete on public.push_log           to service_role;

-- 3. the trigger: a published entry calls the app ---------------------------

create or replace function public.entries_push_on_publish()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  app_url    text;
  secret     text;
  payload    jsonb;
  hdrs       jsonb;
  net_schema text;
begin
  -- Only the moment an entry becomes visible. Editing a published entry is not
  -- new content, and a draft is not either.
  if new.status <> 'published' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = 'published' then
    return new;
  end if;

  select value into app_url from public.push_config where key = 'app_url';
  select value into secret  from public.push_config where key = 'webhook_secret';
  if app_url is null or secret is null then
    return new;
  end if;

  -- Where pg_net lives, whatever schema this project put it in.
  select n.nspname into net_schema
    from pg_extension e join pg_namespace n on n.oid = e.extnamespace
   where e.extname = 'pg_net';
  if net_schema is null then
    return new;
  end if;

  payload := jsonb_build_object(
    'slug',     new.slug,
    'title',    new.title,
    'takeaway', new.takeaway
  );
  hdrs := jsonb_build_object(
    'Content-Type',  'application/json',
    'x-push-secret', secret
  );

  -- A notification must never be the reason a note cannot be saved.
  begin
    execute format(
      'select %I.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 5000)',
      net_schema
    ) using rtrim(app_url, '/') || '/api/push/new-entry', payload, hdrs;
  exception when others then
    raise notice 'push webhook skipped: %', sqlerrm;
  end;

  return new;
end;
$$;

drop trigger if exists entries_push_on_publish on public.entries;
create trigger entries_push_on_publish
  after insert or update of status on public.entries
  for each row
  execute function public.entries_push_on_publish();

-- 4. grants for the two helpers the app already relies on --------------------

grant usage on schema public to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_net') then
    raise notice 'pg_net is ready: a newly published entry will call the app.';
  else
    raise notice 'pg_net is NOT installed: the new-content trigger stays quiet until it is.';
  end if;
end;
$$;
