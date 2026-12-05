-- =====================================================================
-- Task Management App · Phase 2: client master
-- Adds format checks for PAN, GSTIN, TAN and CIN/LLPIN, and a search
-- column so the client list can search name, code, PAN and GSTIN in one go.
-- Run once in Supabase: SQL Editor > New query > paste > Run.
-- Safe to run more than once.
-- =====================================================================

-- ---------- Format checks (the app also checks, with clearer messages) ----

create or replace function public.is_valid_gstin_list(p text[])
returns boolean language sql immutable as $$
  select coalesce(bool_and(g ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'), true)
  from unnest(p) as g
$$;

alter table public.clients drop constraint if exists clients_pan_format;
alter table public.clients add constraint clients_pan_format
  check (pan is null or pan ~ '^[A-Z]{5}[0-9]{4}[A-Z]$');

alter table public.clients drop constraint if exists clients_gstin_format;
alter table public.clients add constraint clients_gstin_format
  check (public.is_valid_gstin_list(gstins));

alter table public.clients drop constraint if exists clients_tan_format;
alter table public.clients add constraint clients_tan_format
  check (tan is null or tan ~ '^[A-Z]{4}[0-9]{5}[A-Z]$');

alter table public.clients drop constraint if exists clients_cin_llpin_format;
alter table public.clients add constraint clients_cin_llpin_format
  check (cin_llpin is null
         or cin_llpin ~ '^[LU][0-9]{5}[A-Z]{2}[0-9]{4}[A-Z]{3}[0-9]{6}$'
         or cin_llpin ~ '^[A-Z]{3}-[0-9]{4}$');

alter table public.clients drop constraint if exists clients_name_not_blank;
alter table public.clients add constraint clients_name_not_blank
  check (btrim(name) <> '');

-- ---------- Search column ------------------------------------------------
-- Lower-case name, code, PAN and every GSTIN, kept up to date by a trigger.

alter table public.clients add column if not exists search_text text not null default '';

create or replace function public.clients_set_search_text()
returns trigger language plpgsql as $$
begin
  new.search_text := lower(concat_ws(' ', new.name, new.client_code, new.pan,
                                     array_to_string(new.gstins, ' '), new.group_name));
  return new;
end $$;

drop trigger if exists clients_search_text on public.clients;
create trigger clients_search_text before insert or update on public.clients
  for each row execute function public.clients_set_search_text();

-- Fill it for any clients that already exist.
update public.clients set search_text = lower(concat_ws(' ', name, client_code, pan,
                                                        array_to_string(gstins, ' '), group_name));

create index if not exists clients_firm_name_idx on public.clients (firm_id, name);

-- ---------- Grants (newer Supabase projects do not add these by themselves) --

grant usage on schema public to anon, authenticated;
grant select, insert, update on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.bootstrap_partner(text, text, text) from public, anon, authenticated;
