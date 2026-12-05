-- =====================================================================
-- Task Management App · Phase 3: compliance types, due-date calendar, mapping
--   * the compliance list from spec Section 5, added for every firm
--   * a change log for due dates (who, when, old date, new date)
--   * an extension or date change updates every open task of that
--     compliance and period, and the app is told how many changed
-- Run once in Supabase: SQL Editor > New query > paste > Run.
-- Safe to run more than once.
-- (0004 is left for a separate client-code change; the two do not depend
-- on each other, so they can be run in either order.)
-- =====================================================================

-- ---------- compliance_types: label style and code format ------------------

alter table public.compliance_types
  add column if not exists annual_label text not null default 'FY';
alter table public.compliance_types drop constraint if exists compliance_types_annual_label_check;
alter table public.compliance_types add constraint compliance_types_annual_label_check
  check (annual_label in ('FY', 'AY'));

alter table public.compliance_types drop constraint if exists compliance_types_code_format;
alter table public.compliance_types add constraint compliance_types_code_format
  check (code ~ '^[A-Z0-9_-]{2,20}$');

alter table public.compliance_types drop constraint if exists compliance_types_name_not_blank;
alter table public.compliance_types add constraint compliance_types_name_not_blank
  check (btrim(name) <> '');

-- ---------- Seed: the compliance list (spec Section 5) -----------------------
-- Due rules: "M+1:20" = 20th of the month after the period ends; a day of 31
-- means the last day of the month; "Mar=..." is a different rule for the
-- period ending in March; "skip=quarter-end" = no Mar/Jun/Sep/Dec periods.
-- AOC-4 and MGT-7 assume the AGM is held on 30 September.

create or replace function public.seed_compliance_types(p_firm_id uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  insert into compliance_types (firm_id, code, name, category, frequency, default_due_rule, annual_label, default_checklist)
  select p_firm_id, s.code, s.name, s.category, s.frequency, s.rule, s.annual_label, s.checklist
  from (values
    ('GSTR1',   'GSTR-1 (monthly)',                 'GST', 'monthly',   'M+1:11',  'FY',
       array['Sales register', 'Credit / debit notes', 'E-invoice and e-way bill details']),
    ('GSTR1Q',  'GSTR-1 / IFF (QRMP)',              'GST', 'quarterly', 'M+1:13',  'FY',
       array['Sales register for the quarter', 'Credit / debit notes']),
    ('GSTR3B',  'GSTR-3B (monthly)',                'GST', 'monthly',   'M+1:20',  'FY',
       array['Sales register', 'Purchase register', 'GSTR-2B reconciliation confirmation', 'Bank statement']),
    ('GSTR3BQ', 'GSTR-3B (QRMP, Gujarat)',          'GST', 'quarterly', 'M+1:22',  'FY',
       array['Sales register', 'Purchase register', 'GSTR-2B reconciliation confirmation', 'Bank statement']),
    ('PMT06',   'GST PMT-06 payment (QRMP)',        'GST', 'monthly',   'M+1:25; skip=quarter-end', 'FY',
       array['Sales and purchase summary for the month']),
    ('GSTR9',   'GSTR-9 / 9C annual return',        'GST', 'annual',    'M+9:31',  'FY',
       array['Audited financial statements', 'GSTR-1 and GSTR-3B summary', 'Input tax credit reconciliation', 'HSN-wise summary']),
    ('TDSPAY',  'TDS / TCS payment',                'TDS', 'monthly',   'M+1:7; Mar=M+1:30', 'FY',
       array['Salary and vendor payment details', 'Deductee PAN list']),
    ('TDSRET',  'TDS return 24Q / 26Q / 27Q',       'TDS', 'quarterly', 'M+1:31; Mar=M+2:31', 'FY',
       array['Challan details', 'Deductee-wise payment details', 'Deductee PANs']),
    ('TCSRET',  'TCS return 27EQ',                  'TDS', 'quarterly', 'M+1:15; Mar=M+2:15', 'FY',
       array['Challan details', 'Collectee-wise sales details', 'Collectee PANs']),
    ('ADVTAX',  'Advance tax instalment',           'Income Tax', 'quarterly', 'M+0:15', 'FY',
       array['Estimated income for the year', 'TDS / TCS credit details']),
    ('ITR',     'Income tax return (non-audit)',    'Income Tax', 'annual', 'M+4:31', 'AY',
       array['Form 16 / 16A', 'AIS and TIS', 'Bank statements and interest certificates', 'Capital gains statements', 'Investment and deduction proofs']),
    ('TAR',     'Tax audit report',                 'Audit', 'annual', 'M+6:30', 'AY',
       array['Books of account', 'Bank statements', 'Fixed asset register', 'Stock statement', 'Loan confirmations']),
    ('ITRA',    'Income tax return (audit cases)',  'Income Tax', 'annual', 'M+7:31', 'AY',
       array['Tax audit report', 'Audited financial statements', 'AIS and TIS', 'Advance tax and TDS details']),
    ('AOC4',    'AOC-4 financial statements',       'ROC', 'annual', 'M+7:30', 'FY',
       array['Audited financial statements', 'Board report', 'Auditor''s report', 'AGM date']),
    ('MGT7',    'MGT-7 / 7A annual return',         'ROC', 'annual', 'M+8:29', 'FY',
       array['Shareholding pattern', 'Director details', 'AGM date', 'Board meeting details']),
    ('PFESI',   'PF / ESI payment',                 'Payroll', 'monthly', 'M+1:15', 'FY',
       array['Attendance and salary sheet', 'New joiners and leavers']),
    ('ADHOC',   'Any other work (notices, certificates, registrations)', 'Other', 'one-time', null, 'FY',
       array[]::text[])
  ) as s(code, name, category, frequency, rule, annual_label, checklist)
  where not exists (
    select 1 from compliance_types c
    where c.firm_id = p_firm_id and c.code = s.code and not c.is_deleted
  );
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.seed_compliance_types(uuid) from public, anon, authenticated;

-- New firms get the list too.
create or replace function public.firms_seed_compliance_types()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform seed_compliance_types(new.id);
  return new;
end $$;
drop trigger if exists firms_seed on public.firms;
create trigger firms_seed after insert on public.firms
  for each row execute function public.firms_seed_compliance_types();

-- Existing firms.
select public.seed_compliance_types(id) from public.firms where not is_deleted;

-- ---------- due_dates: checks ---------------------------------------------

alter table public.due_dates drop constraint if exists due_dates_period_order;
alter table public.due_dates add constraint due_dates_period_order
  check (period_start is null or period_end is null or period_start <= period_end);

create index if not exists due_dates_firm_due_idx on public.due_dates (firm_id, due_date);

-- ---------- Due-date change log (spec S6) ----------------------------------

create table if not exists public.due_date_changes (
  id           uuid primary key default gen_random_uuid(),
  firm_id      uuid not null references public.firms (id),
  due_date_id  uuid not null references public.due_dates (id),
  user_id      uuid references public.users (id),
  field        text not null check (field in ('created', 'due_date', 'extended_due_date', 'deleted', 'restored')),
  old_value    date,
  new_value    date,
  note         text,
  at           timestamptz not null default now(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  is_deleted   boolean not null default false
);
create index if not exists due_date_changes_due_idx on public.due_date_changes (due_date_id, at);

drop trigger if exists due_date_changes_touch on public.due_date_changes;
create trigger due_date_changes_touch before update on public.due_date_changes
  for each row execute function public.touch_updated_at();

create or replace function public.log_due_date_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into due_date_changes (firm_id, due_date_id, user_id, field, new_value, note)
    values (new.firm_id, new.id, auth.uid(), 'created', new.due_date, new.notes);
    return new;
  end if;
  if new.due_date is distinct from old.due_date then
    insert into due_date_changes (firm_id, due_date_id, user_id, field, old_value, new_value, note)
    values (new.firm_id, new.id, auth.uid(), 'due_date', old.due_date, new.due_date, new.notes);
  end if;
  if new.extended_due_date is distinct from old.extended_due_date then
    insert into due_date_changes (firm_id, due_date_id, user_id, field, old_value, new_value, note)
    values (new.firm_id, new.id, auth.uid(), 'extended_due_date', old.extended_due_date, new.extended_due_date, new.notes);
  end if;
  if new.is_deleted is distinct from old.is_deleted then
    insert into due_date_changes (firm_id, due_date_id, user_id, field, note)
    values (new.firm_id, new.id, auth.uid(), case when new.is_deleted then 'deleted' else 'restored' end, new.notes);
  end if;
  return new;
end $$;
drop trigger if exists due_dates_log on public.due_dates;
create trigger due_dates_log after insert or update on public.due_dates
  for each row execute function public.log_due_date_change();

-- ---------- Extension updates open tasks (spec R4, S3) ---------------------
-- A task's due_date is the effective date: the extended date if there is one.

create or replace function public.sync_task_due_dates()
returns trigger language plpgsql as $$
begin
  if coalesce(new.extended_due_date, new.due_date) is distinct from coalesce(old.extended_due_date, old.due_date)
     and not new.is_deleted then
    update public.tasks t
       set due_date = coalesce(new.extended_due_date, new.due_date)
     where t.firm_id = new.firm_id
       and t.compliance_type_id = new.compliance_type_id
       and t.period_label = new.period_label
       and not t.is_deleted
       and t.status not in ('filed', 'not_applicable')
       and t.due_date is distinct from coalesce(new.extended_due_date, new.due_date);
  end if;
  return new;
end $$;
drop trigger if exists due_dates_sync_tasks on public.due_dates;
create trigger due_dates_sync_tasks after update on public.due_dates
  for each row execute function public.sync_task_due_dates();

-- Save one calendar entry and return how many open tasks changed (spec S3).
-- Runs as the signed-in user, so Row Level Security still applies.
create or replace function public.save_due_date(p_id uuid, p_due_date date, p_extended_due_date date, p_notes text)
returns integer language plpgsql set search_path = public as $$
declare
  v_row due_dates;
  v_count integer;
begin
  if not is_partner_or_manager() then
    raise exception 'Only a partner or manager can change due dates';
  end if;
  select * into v_row from due_dates where id = p_id and not is_deleted;
  if v_row.id is null then
    raise exception 'Due date not found';
  end if;
  select count(*) into v_count from tasks t
   where t.firm_id = v_row.firm_id
     and t.compliance_type_id = v_row.compliance_type_id
     and t.period_label = v_row.period_label
     and not t.is_deleted
     and t.status not in ('filed', 'not_applicable')
     and t.due_date is distinct from coalesce(p_extended_due_date, p_due_date);
  update due_dates
     set due_date = p_due_date, extended_due_date = p_extended_due_date, notes = nullif(btrim(p_notes), '')
   where id = p_id;
  return v_count;
end $$;

-- ---------- Row Level Security for the new table --------------------------
-- Partners and managers read the log; rows are written only by the trigger.

alter table public.due_date_changes enable row level security;
drop policy if exists due_date_changes_select on public.due_date_changes;
create policy due_date_changes_select on public.due_date_changes for select to authenticated
  using (firm_id = public.auth_firm_id() and public.is_partner_or_manager());

-- ---------- Grants (newer Supabase projects do not add these by themselves) --

grant usage on schema public to anon, authenticated;
grant select, insert, update on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.bootstrap_partner(text, text, text) from public, anon, authenticated;
revoke execute on function public.seed_compliance_types(uuid) from public, anon, authenticated;
