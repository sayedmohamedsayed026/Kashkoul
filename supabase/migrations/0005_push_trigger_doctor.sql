-- ============================================================================
-- Kashkoul — the new-entry trigger, made visible.
--
-- Paste this whole file into Supabase → SQL Editor → Run. Harmless if run
-- twice.
--
-- Why it exists: after 0004 the tables and the routes work, but a published
-- entry did not call the app. The trigger was silent, and a silent trigger is
-- indistinguishable from a working one until a note goes unannounced. This
-- version records what it did in push_config before it does it, so the answer
-- to "why did nothing arrive" is a row you can read instead of a guess:
--
--   trigger_last_run_at    the trigger fired
--   trigger_net_schema     which schema pg_net lives in, or 'none'
--   trigger_last_error     the database's own words, or empty on success
-- ============================================================================

create extension if not exists pg_net;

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
  failure    text;
begin
  -- Only the moment an entry becomes visible.
  if new.status <> 'published' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = 'published' then
    return new;
  end if;

  insert into public.push_config (key, value, updated_at)
  values ('trigger_last_run_at', now()::text, now())
  on conflict (key) do update set value = excluded.value, updated_at = now();

  select value into app_url from public.push_config where key = 'app_url';
  select value into secret  from public.push_config where key = 'webhook_secret';
  if app_url is null or secret is null then
    insert into public.push_config (key, value, updated_at)
    values ('trigger_last_error', 'push_config has no app_url or webhook_secret', now())
    on conflict (key) do update set value = excluded.value, updated_at = now();
    return new;
  end if;

  -- Where pg_net lives on this project, whatever schema it was installed in.
  select n.nspname into net_schema
    from pg_extension e join pg_namespace n on n.oid = e.extnamespace
   where e.extname = 'pg_net';

  insert into public.push_config (key, value, updated_at)
  values ('trigger_net_schema', coalesce(net_schema, 'none'), now())
  on conflict (key) do update set value = excluded.value, updated_at = now();

  if net_schema is null then
    insert into public.push_config (key, value, updated_at)
    values ('trigger_last_error', 'pg_net is not installed on this project', now())
    on conflict (key) do update set value = excluded.value, updated_at = now();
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

  begin
    execute format(
      'select %I.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 5000)',
      net_schema
    ) using rtrim(app_url, '/') || '/api/push/new-entry', payload, hdrs;

    insert into public.push_config (key, value, updated_at)
    values ('trigger_last_error', '', now())
    on conflict (key) do update set value = '', updated_at = now();
  exception when others then
    failure := sqlerrm;
    insert into public.push_config (key, value, updated_at)
    values ('trigger_last_error', failure, now())
    on conflict (key) do update set value = excluded.value, updated_at = now();
  end;

  return new;
end;
$$;

drop trigger if exists entries_push_on_publish on public.entries;
create trigger entries_push_on_publish
  after insert or update of status on public.entries
  for each row
  execute function public.entries_push_on_publish();

-- What the editor shows after the run: where pg_net is, and what the trigger
-- has done so far.
select e.extname as extension, n.nspname as schema
  from pg_extension e join pg_namespace n on n.oid = e.extnamespace
 where e.extname = 'pg_net';

select key, left(coalesce(value, ''), 60) as value
  from public.push_config
 where key like 'trigger_%'
 order by key;
