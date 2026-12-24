-- The address each application was sent to.
--
-- The tracker knew the company and its domain, but never the inbox the mail
-- actually went to, so "show me everything I sent to one recruiter" was not a
-- question the table could answer. This is that column. It is the address as
-- sent, lowercased, because it exists to be searched and addresses differ only
-- by case in practice.
--
-- Existing rows keep null until they are filled in: scripts/tracker-set-sent-to.mjs
-- does that from a list of company/role/address, and the ingest endpoint takes
-- "sent_to" for everything from here on.

alter table public.applications
  add column if not exists sent_to text;

comment on column public.applications.sent_to is
  'Lowercased address the application was sent to; searched from /tracker?to=...';

-- Search is a partial, case-insensitive match ("royal-hr" finds
-- ats@royal-hr.com), which no btree index serves. At a few dozen rows per owner
-- a sequential scan is the cheapest plan there is, so no index here on purpose;
-- if the list ever grows past a few thousand, this is the line to add:
--   create extension if not exists pg_trgm;
--   create index applications_sent_to_trgm on public.applications
--     using gin (sent_to gin_trgm_ops);
