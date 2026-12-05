-- =====================================================================
-- Task Management App · Phase 6: dashboard
--   * dashboard_summary(): the dashboard counts (spec D1), follow-ups
--     due today (D4/F6) and open / overdue tasks per person (D3), worked
--     out in the database in one call so the page stays fast with
--     thousands of tasks
--   * runs as the signed-in user, so Row Level Security applies: staff
--     get their own workload, partners and managers the whole firm
-- Safe to run more than once.
-- =====================================================================

create index if not exists tasks_firm_completed_idx on public.tasks (firm_id, completed_on)
  where not is_deleted and status = 'filed';
create index if not exists tasks_firm_follow_up_idx on public.tasks (firm_id, next_follow_up_on)
  where not is_deleted and status = 'waiting_on_client';

-- The same rules as the task list filters (src/app/(app)/tasks/query.ts), so
-- clicking a count opens a list with exactly that many tasks (spec D5):
--   overdue           open and due date before today
--   due this week     open and due today to Sunday
--   waiting on client status Waiting on client
--   ready for review  status Ready for review
--   completed month   Filed / Completed with completed_on in this month
--   follow-ups today  Waiting on client with next follow-up on or before today
create or replace function public.dashboard_summary(p_today date default null)
returns jsonb
language sql stable security invoker set search_path = public as $$
  with d as (
    select coalesce(p_today, (now() at time zone 'Asia/Kolkata')::date) as today
  ), w as (
    select today,
           today + (7 - extract(isodow from today)::int) as week_end,
           date_trunc('month', today)::date as month_start
    from d
  ), t as (
    select tk.assigned_to, tk.status, tk.due_date, tk.completed_on, tk.next_follow_up_on,
           tk.status in ('not_started', 'waiting_on_client', 'in_progress', 'ready_for_review') as is_open
    from tasks tk
    where not tk.is_deleted
  )
  select jsonb_build_object(
    'today', w.today,
    'overdue', (select count(*) from t where is_open and due_date < w.today),
    'due_this_week', (select count(*) from t where is_open and due_date between w.today and w.week_end),
    'waiting_on_client', (select count(*) from t where status = 'waiting_on_client'),
    'ready_for_review', (select count(*) from t where status = 'ready_for_review'),
    'completed_this_month', (select count(*) from t where status = 'filed' and completed_on between w.month_start and w.today),
    'follow_ups_today', (select count(*) from t where status = 'waiting_on_client' and next_follow_up_on <= w.today),
    'workload', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', assigned_to, 'open', open, 'overdue', overdue)
                       order by overdue desc, open desc)
      from (
        select assigned_to,
               count(*) as open,
               count(*) filter (where due_date < w.today) as overdue
        from t where is_open
        group by assigned_to
      ) x
    ), '[]'::jsonb)
  )
  from w;
$$;

revoke all on function public.dashboard_summary(date) from public, anon;
grant execute on function public.dashboard_summary(date) to authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.dashboard_summary(date) to service_role;
  end if;
end $$;
