-- =====================================================================
-- Task Management App · Phase 5: recurring task engine
--   * generate_recurring_tasks(): for every active client compliance,
--     creates the task of each period whose due date (or extended due
--     date) falls within the next 30 days, if it was never created
--   * the same function shows a preview without saving (spec R5)
--   * a run log, so the office can see when tasks were last generated
--     and by whom (blank = the daily 7 AM job)
-- Run once in Supabase: SQL Editor > New query > paste > Run.
-- Safe to run more than once.
-- =====================================================================

-- ---------- Period label -> first day of the period --------------------------
-- "Nov-2026" -> 01-11-2026, "Q3 FY 2026-27" -> 01-10-2026,
-- "H2 FY 2026-27" -> 01-10-2026, "FY 2026-27" -> 01-04-2026,
-- "AY 2027-28" -> 01-04-2026. Anything else -> null.

create or replace function public.period_label_start(p_label text)
returns date language plpgsql immutable set search_path = public as $$
declare
  v text := btrim(regexp_replace(coalesce(p_label, ''), '\s+', ' ', 'g'));
  m text[];
  months text[] := array['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
begin
  m := regexp_match(v, '^([A-Za-z]{3})-(\d{4})$');
  if m is not null then
    if array_position(months, lower(m[1])) is null then return null; end if;
    return make_date(m[2]::int, array_position(months, lower(m[1])), 1);
  end if;
  m := regexp_match(v, '^Q([1-4]) FY (\d{4})-\d{2}$', 'i');
  if m is not null then
    return (make_date(m[2]::int, 4, 1) + make_interval(months => (m[1]::int - 1) * 3))::date;
  end if;
  m := regexp_match(v, '^H([12]) FY (\d{4})-\d{2}$', 'i');
  if m is not null then
    return (make_date(m[2]::int, 4, 1) + make_interval(months => (m[1]::int - 1) * 6))::date;
  end if;
  m := regexp_match(v, '^FY (\d{4})-\d{2}$', 'i');
  if m is not null then return make_date(m[1]::int, 4, 1); end if;
  m := regexp_match(v, '^AY (\d{4})-\d{2}$', 'i');
  if m is not null then return make_date(m[1]::int - 1, 4, 1); end if;
  return null;
end $$;

-- ---------- Run log ----------------------------------------------------------

create table if not exists public.task_generation_runs (
  id             uuid primary key default gen_random_uuid(),
  firm_id        uuid not null references public.firms (id),
  run_by         uuid references public.users (id),   -- null = the daily job
  created_count  integer not null default 0,
  at             timestamptz not null default now(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  is_deleted     boolean not null default false
);
create index if not exists task_generation_runs_firm_at_idx on public.task_generation_runs (firm_id, at desc);

drop trigger if exists task_generation_runs_touch on public.task_generation_runs;
create trigger task_generation_runs_touch before update on public.task_generation_runs
  for each row execute function public.touch_updated_at();

alter table public.task_generation_runs enable row level security;
drop policy if exists task_generation_runs_select on public.task_generation_runs;
create policy task_generation_runs_select on public.task_generation_runs for select to authenticated
  using (firm_id = public.auth_firm_id() and public.is_partner_or_manager());
-- Rows are written only by generate_recurring_tasks().

-- ---------- The engine (spec R1 to R5) ----------------------------------------
-- p_preview = true: list the tasks that would be created, save nothing.
-- p_preview = false: create them and log the run.
-- Signed-in partner or manager: their own firm. No signed-in user (the daily
-- job, using the secret key): every firm.
-- "Already created" counts deleted tasks too, so a task the partner deleted
-- is not created again.

drop function if exists public.generate_recurring_tasks(boolean, integer, date);
create or replace function public.generate_recurring_tasks(
  p_preview boolean default true,
  p_days    integer default 30,
  p_today   date default null
)
returns table (
  task_id            uuid,
  firm_id            uuid,
  client_id          uuid,
  client_name        text,
  compliance_type_id uuid,
  period_label       text,
  title              text,
  assigned_to        uuid,
  assignee_name      text,
  due_date           date
)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_today date := coalesce(p_today, (now() at time zone 'Asia/Kolkata')::date);
  v_firm  uuid;
begin
  if auth.uid() is not null then
    if not is_partner_or_manager() then
      raise exception 'Only a partner or manager can generate tasks';
    end if;
    v_firm := auth_firm_id();
  end if;
  if p_days is null or p_days < 0 or p_days > 120 then
    raise exception 'Days ahead must be between 0 and 120';
  end if;

  if p_preview then
    return query
    select null::uuid, cand.firm_id, cand.client_id, c.name, cand.compliance_type_id, cand.period_label,
           cand.title, cand.assigned_to, u.name, cand.due_date
      from public.recurring_task_candidates(v_firm, v_today, p_days) cand
      join clients c on c.id = cand.client_id
      left join users u on u.id = cand.assigned_to
     order by cand.due_date, c.name, cand.title;
    return;
  end if;

  return query
  with ins as (
    insert into tasks (firm_id, client_id, compliance_type_id, period_label, title,
                       assigned_to, due_date, priority, source, status)
    select cand.firm_id, cand.client_id, cand.compliance_type_id, cand.period_label, cand.title,
           cand.assigned_to, cand.due_date, 'normal', 'recurring', 'not_started'
      from public.recurring_task_candidates(v_firm, v_today, p_days) cand
    on conflict (firm_id, client_id, compliance_type_id, period_label)
       where compliance_type_id is not null and not is_deleted
    do nothing
    returning tasks.id, tasks.firm_id, tasks.client_id, tasks.compliance_type_id,
              tasks.period_label, tasks.title, tasks.assigned_to, tasks.due_date
  ),
  runs as (
    insert into task_generation_runs (firm_id, run_by, created_count)
    select f.id, auth.uid(), (select count(*) from ins where ins.firm_id = f.id)
      from firms f
     where not f.is_deleted and (v_firm is null or f.id = v_firm)
    returning 1
  )
  select ins.id, ins.firm_id, ins.client_id, c.name, ins.compliance_type_id, ins.period_label,
         ins.title, ins.assigned_to, u.name, ins.due_date
    from ins
    join clients c on c.id = ins.client_id
    left join users u on u.id = ins.assigned_to
   order by ins.due_date, c.name, ins.title;
end $$;

-- The tasks the engine would create today (shared by preview and create).
create or replace function public.recurring_task_candidates(p_firm uuid, p_today date, p_days integer)
returns table (
  firm_id uuid, client_id uuid, compliance_type_id uuid, period_label text,
  title text, assigned_to uuid, due_date date
)
language sql stable set search_path = public as $$
  select cc.firm_id, cc.client_id, cc.compliance_type_id, d.period_label,
         btrim(regexp_replace(t.name, '\s*\(.*?\)\s*', ' ', 'g')) || ' – ' || d.period_label,
         coalesce(cc.assigned_to, c.default_staff_id),
         coalesce(d.extended_due_date, d.due_date)
    from client_compliances cc
    join clients c          on c.id = cc.client_id and c.active and not c.is_deleted
    join compliance_types t on t.id = cc.compliance_type_id and not t.is_deleted and t.frequency <> 'one-time'
    join due_dates d        on d.firm_id = cc.firm_id and d.compliance_type_id = cc.compliance_type_id
                           and not d.is_deleted
   where cc.active and not cc.is_deleted
     and (p_firm is null or cc.firm_id = p_firm)
     and coalesce(d.extended_due_date, d.due_date) between p_today and p_today + p_days
     -- within the mapping's start and end period (spec M3)
     and coalesce(d.period_start, period_label_start(d.period_label))
         >= coalesce(period_label_start(cc.start_period), '-infinity'::date)
     and (nullif(btrim(cc.end_period), '') is null
          or coalesce(d.period_start, period_label_start(d.period_label)) <= period_label_start(cc.end_period))
     -- never twice: a task for this client, compliance and period, even a deleted one
     and not exists (
       select 1 from tasks x
        where x.firm_id = cc.firm_id and x.client_id = cc.client_id
          and x.compliance_type_id = cc.compliance_type_id and x.period_label = d.period_label
     )
$$;

-- ---------- Grants -------------------------------------------------------------

grant select on public.task_generation_runs to authenticated;
revoke execute on function public.recurring_task_candidates(uuid, date, integer) from public, anon, authenticated;
revoke execute on function public.generate_recurring_tasks(boolean, integer, date) from public, anon;
grant execute on function public.generate_recurring_tasks(boolean, integer, date) to authenticated;
-- The daily job signs in with the secret key (the service_role).
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant usage on schema public to service_role;
    grant select, insert, update on all tables in schema public to service_role;
    grant execute on all functions in schema public to service_role;
  end if;
end $$;
