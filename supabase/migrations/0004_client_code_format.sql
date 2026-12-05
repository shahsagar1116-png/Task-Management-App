-- =====================================================================
-- Task Management App · Client code format per firm
-- The partner chooses how new client codes look, e.g. SBS001, SBS002.
-- Existing client codes are not changed.
-- Run once in Supabase: SQL Editor > New query > paste > Run.
-- Safe to run more than once.
-- =====================================================================

alter table public.firms add column if not exists client_code_prefix text not null default 'C';
alter table public.firms add column if not exists client_code_digits integer not null default 4;

alter table public.firms drop constraint if exists firms_client_code_prefix_format;
alter table public.firms add constraint firms_client_code_prefix_format
  check (client_code_prefix ~ '^[A-Z0-9/-]{0,10}$');

alter table public.firms drop constraint if exists firms_client_code_digits_range;
alter table public.firms add constraint firms_client_code_digits_range
  check (client_code_digits between 1 and 8);

grant select, insert, update on all tables in schema public to authenticated;
