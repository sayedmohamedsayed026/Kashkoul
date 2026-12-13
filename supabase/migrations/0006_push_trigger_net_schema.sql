-- ============================================================================
-- Kashkoul — the new-entry trigger, pointed at the right function.
--
-- Paste this whole file into Supabase → SQL Editor → Run. Harmless if run
-- twice.
--
-- What 0005 found: the trigger runs, and it records this in push_config:
--
--   trigger_net_schema = public
--   trigger_last_error = function public.http_post(...) does not exist
--
-- pg_net reports its schema as public on this project while its functions
-- actually live in net, so guessing the schema from the extension row points at
-- nothing. This version finds http_post by asking Postgres where the function
-- is, which is the only answer that stays true whatever schema the extension
-- was installed into.
-- ============================================================================

create extension if not exists pg_net;

create or replace function public.entries_push_on_publish()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  app_url     text;
  secret      text;
  payload     jsonb;
  hdrs        jsonb;
  net_schema  text;
  failure     text;
begin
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

  -- Where the function actually is, not where the extension says it is.
  select n.nspname into net_schema
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where p.proname = 'http_post'
   order by (n.nspname = 'net') desc, (n.nspname = 'extensions') desc, n.nspname
   limit 1;

  insert into public.push_config (key, value, updated_at)
  values ('trigger_net_schema', coalesce(net_schema, 'none'), now())
  on conflict (key) do update set value = excluded.value, updated_at = now();

  if net_schema is null then
    insert into public.push_config (key, value, updated_at)
    values ('trigger_last_error', 'no http_post function found: pg_net is not installed', now())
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

-- What the editor shows after the run: where http_post really is.
select n.nspname as http_post_schema, p.proname as function
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where p.proname = 'http_post'
 order by (n.nspname = 'net') desc, n.nspname;
