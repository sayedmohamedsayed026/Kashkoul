-- Where each application stands, as one state the list can be filtered by.
--
-- The table already knew the facts separately: channel says whether it was ever
-- sent, replied/replied_at say whether anyone wrote back, reply_kind says what
-- the reply was. It never had a single column that answered "where does this
-- stand now", so a row of status tabs had nothing to filter on.
--
-- Two columns, one source of truth:
--   status   what he recorded himself. Null means "read it from the mail".
--   outcome  the effective state: status when he set one, otherwise derived
--            from channel/replied/reply_kind. Postgres computes it, so the row,
--            the filter and the tab counts cannot drift apart.
--
-- 'accepted' has no derivation on purpose. A reply classifier cannot tell "we
-- are pleased to offer you the role" from "we are unable to offer you the
-- role" often enough to be trusted, so an acceptance is only ever recorded by
-- him, and no existing row is guessed into it.

alter table public.applications
  add column if not exists status text;

alter table public.applications
  drop constraint if exists applications_status_check;

alter table public.applications
  add constraint applications_status_check
  check (status is null or status in ('waiting', 'interview', 'rejected', 'accepted'));

comment on column public.applications.status is
  'Outcome he recorded himself: waiting, interview, rejected, accepted. Null means derive it from the mail.';

alter table public.applications
  add column if not exists outcome text generated always as (
    case
      when status is not null then status
      when channel = 'draft' then 'draft'
      when not replied then 'waiting'
      when reply_kind = 'rejection' then 'rejected'
      when reply_kind = 'interview' then 'interview'
      else 'replied'
    end
  ) stored;

comment on column public.applications.outcome is
  'Effective state, filtered from /tracker?outcome=...: status when he set one, otherwise derived from the mail.';

-- No index on purpose, same as 0007: a few dozen rows per owner is a sequential
-- scan either way. If the list ever grows past a few thousand, this is the line
-- to add:
--   create index applications_owner_outcome_idx
--     on public.applications (user_id, outcome, applied_at desc);
