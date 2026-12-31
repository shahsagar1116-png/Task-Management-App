-- =====================================================================
-- Task Management App · Due dates for the go-live on 1 January 2027
--   * TCS return: from tax year 2026-27 it is due with the TDS return
--     (31 Jul, 31 Oct, 31 Jan, 31 May; Income-tax Rules 2026, Rule 219),
--     no longer on the 15th
--   * AOC-4 for FY 2025-26: extended to 31-01-2027 (MCA General Circular 07/2026)
--   * MGT-7 / 7A for FY 2025-26: extended to 31-01-2027 (MCA General Circular 05/2026)
--   * the "Test extension" note left on GSTR-3B Nov-2026 is cleared
-- Run once in Supabase: SQL Editor > New query > paste > Run.
-- Safe to run more than once. Dates someone changed by hand are left alone;
-- open tasks move with the calendar (trigger due_dates_sync_tasks).
-- =====================================================================

update public.compliance_types
   set default_due_rule = 'M+1:31; Mar=M+2:31'
 where code = 'TCSRET' and default_due_rule = 'M+1:15; Mar=M+2:15';

-- Upcoming TCS dates still on the old default (always the 15th of a 31-day month).
update public.due_dates d
   set due_date = d.due_date + 16
  from public.compliance_types t
 where t.id = d.compliance_type_id and t.code = 'TCSRET'
   and not d.is_deleted
   and d.due_date >= date '2027-01-01'
   and extract(day from d.due_date) = 15
   and extract(month from d.due_date) in (1, 5, 7, 10);

update public.due_dates d
   set extended_due_date = date '2027-01-31',
       notes = case t.code when 'AOC4' then 'MCA General Circular 07/2026 dated 30-12-2026'
                           else 'MCA General Circular 05/2026 dated 24-10-2026' end
  from public.compliance_types t
 where t.id = d.compliance_type_id and t.code in ('AOC4', 'MGT7')
   and d.period_label = 'FY 2025-26'
   and not d.is_deleted and d.extended_due_date is null;

update public.due_dates d
   set notes = null
  from public.compliance_types t
 where t.id = d.compliance_type_id and t.code = 'GSTR3B'
   and d.period_label = 'Nov-2026' and d.extended_due_date is null
   and d.notes = 'Test extension';

-- New firms get the new TCS rule too (as 0023, plus the TCSRET line).
create or replace function public.firms_seed_compliance_types()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform seed_compliance_types(new.id);
  update compliance_types set requires_ack = true
   where firm_id = new.id
     and code in ('GSTR1', 'GSTR1Q', 'GSTR3B', 'GSTR3BQ', 'GSTR9', 'TDSRET', 'TCSRET',
                  'ITR', 'ITRA', 'TAR', 'AOC4', 'MGT7');
  update compliance_types set default_due_rule = 'M+1:31; Mar=M+2:31'
   where firm_id = new.id and code = 'TCSRET';
  perform seed_composition_types(new.id);
  return new;
end $$;
