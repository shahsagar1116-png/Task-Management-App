-- =====================================================================
-- Task Management App · Office holidays
--   * firm_holidays: the firm's holidays, one row per day, managed on the
--     Settings > Holidays page and marked in the task calendar
--   * Sundays are not stored: the app marks every Sunday by itself
--   * the 2027 list given by Sagar is filled in
-- Only marks days: no task or due date is moved.
-- Run once in Supabase: SQL Editor > New query > paste > Run.
-- Safe to run more than once.
-- =====================================================================

create table if not exists public.firm_holidays (
  id          uuid primary key default gen_random_uuid(),
  firm_id     uuid not null references public.firms (id),
  day         date not null,
  name        text not null check (btrim(name) <> '' and length(name) <= 60),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  is_deleted  boolean not null default false
);
create unique index if not exists firm_holidays_firm_day_uniq
  on public.firm_holidays (firm_id, day) where not is_deleted;

drop trigger if exists firm_holidays_touch on public.firm_holidays;
create trigger firm_holidays_touch before update on public.firm_holidays
  for each row execute function public.touch_updated_at();
drop trigger if exists firm_holidays_firm on public.firm_holidays;
create trigger firm_holidays_firm before insert on public.firm_holidays
  for each row execute function public.set_firm_id();

-- Everyone in the firm sees them; changing them needs the same permission as
-- the due-date calendar.
alter table public.firm_holidays enable row level security;
drop policy if exists firm_holidays_select on public.firm_holidays;
create policy firm_holidays_select on public.firm_holidays for select to authenticated
  using (firm_id = (select public.auth_firm_id()));
drop policy if exists firm_holidays_insert on public.firm_holidays;
create policy firm_holidays_insert on public.firm_holidays for insert to authenticated
  with check (firm_id = (select public.auth_firm_id()) and (select public.has_perm('compliance_setup')));
drop policy if exists firm_holidays_update on public.firm_holidays;
create policy firm_holidays_update on public.firm_holidays for update to authenticated
  using (firm_id = (select public.auth_firm_id()) and (select public.has_perm('compliance_setup')))
  with check (firm_id = (select public.auth_firm_id()));
grant select, insert, update on public.firm_holidays to authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select, insert, update on public.firm_holidays to service_role;
  end if;
end $$;

-- 2027 holidays (skipped for a firm that already has a list).
insert into public.firm_holidays (firm_id, day, name)
select f.id, h.day::date, h.name
  from public.firms f
 cross join (values
   ('2027-01-14', 'Uttarayan'),
   ('2027-01-15', 'Uttarayan'),
   ('2027-01-26', 'Republic Day'),
   ('2027-03-22', 'Holi'),
   ('2027-08-15', 'Independence Day'),
   ('2027-08-17', 'Rakshabandhan'),
   ('2027-09-04', 'Samvatsari/Ganesh Chaturthi'),
   ('2027-10-27', 'Diwali'),
   ('2027-10-28', 'Diwali'),
   ('2027-10-29', 'Diwali'),
   ('2027-10-30', 'Diwali'),
   ('2027-10-31', 'Diwali')
 ) as h (day, name)
 where not exists (select 1 from public.firm_holidays x where x.firm_id = f.id);
