-- =====================================================================
-- Task Management App · Client type "AOP" (association of persons)
-- Allows the new type on clients. Existing clients are not changed.
-- Run once in Supabase: SQL Editor > New query > paste > Run.
-- Safe to run more than once.
-- =====================================================================

alter table public.clients drop constraint if exists clients_type_check;
alter table public.clients add constraint clients_type_check
  check (type in ('individual', 'huf', 'firm', 'llp', 'company', 'trust', 'aop'));
