-- =====================================================================
-- Task Management App · A reviewer can open the tasks they review
--
-- Run this whole file once in the Supabase SQL Editor. Safe to run again.
--
-- Someone without "See and work on all tasks" (a manager, today) could be
-- chosen as reviewer and got the notice, but could not open the task.
-- Now the person chosen as reviewer on a task can:
--   * open that task, with its checklist, history and follow-ups, and comment
--   * work on it (approve and file, send back, edit) once it is Ready for
--     review, and correct or reopen it after it is closed
-- While the assignee is still working on it, the reviewer can only look and
-- comment. Everyone else's tasks stay hidden, and the role ticks on the Users
-- page still decide who may mark a task filed.
--
-- Their own task list, dashboard counts and calendar stay their own work;
-- tasks to review are listed under "Waiting for your review".
-- =====================================================================

-- Tasks a person can open: all with "tasks_all", else their own and the ones
-- they review.
create or replace function public.can_see_task(p_task_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from tasks t
    where t.id = p_task_id
      and t.firm_id = auth_firm_id()
      and (has_perm('tasks_all') or t.assigned_to = auth.uid() or t.reviewer_id = auth.uid())
  )
$$;

-- Tasks a person can change: as above, but a reviewer only from Ready for
-- review onwards. The tasks_update rule below says the same.
create or replace function public.can_work_on_task(p_task_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from tasks t
    where t.id = p_task_id
      and t.firm_id = auth_firm_id()
      and (has_perm('tasks_all') or t.assigned_to = auth.uid()
           or (t.reviewer_id = auth.uid() and t.status in ('ready_for_review', 'filed', 'not_applicable')))
  )
$$;
revoke execute on function public.can_work_on_task(uuid) from public, anon;
grant execute on function public.can_work_on_task(uuid) to authenticated;

alter policy tasks_select on public.tasks
  using ((firm_id = (select public.auth_firm_id()))
         and ((select public.has_perm('tasks_all')) or (assigned_to = (select auth.uid()))
              or (reviewer_id = (select auth.uid()))));
alter policy tasks_update on public.tasks
  using ((firm_id = (select public.auth_firm_id()))
         and ((select public.has_perm('tasks_all')) or (assigned_to = (select auth.uid()))
              or (reviewer_id = (select auth.uid()) and status in ('ready_for_review', 'filed', 'not_applicable'))))
  with check ((firm_id = (select public.auth_firm_id()))
              and ((select public.has_perm('tasks_all')) or (select public.has_perm('tasks_assign'))
                   or (assigned_to = (select auth.uid())) or (reviewer_id = (select auth.uid()))));

-- Checklist and follow-ups: seen with the task (can_see_task, unchanged rules),
-- changed only by someone who can work on it. Comments stay open to the reviewer.
alter policy task_documents_insert on public.task_documents
  with check ((firm_id = (select public.auth_firm_id())) and public.can_work_on_task(task_id));
alter policy task_documents_update on public.task_documents
  using ((firm_id = (select public.auth_firm_id())) and public.can_work_on_task(task_id))
  with check ((firm_id = (select public.auth_firm_id())) and public.can_work_on_task(task_id));
alter policy follow_ups_insert on public.follow_ups
  with check ((firm_id = (select public.auth_firm_id())) and (sent_by = (select auth.uid()))
              and ((select public.has_perm('tasks_all')) or ((task_id is not null) and public.can_work_on_task(task_id))));

-- ---------- Dashboard: own work stays own work --------------------------------
-- Same functions as 0008 and 0019; the only change is that someone without
-- "tasks_all" is counted on the tasks assigned to them, not those they review.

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
      and ((select auth.uid()) is null                 -- SQL Editor or a job
           or (select public.has_perm('tasks_all'))
           or tk.assigned_to = (select auth.uid()))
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

-- Everything the dashboard shows, in one request.
--   p_ct       compliance chosen for the status grid (null: GSTR-3B, else the first)
--   p_periods  the grid's periods for the chosen year, by kind:
--              {"monthly": [...], "quarterly": [...], "half-yearly": [...], "FY": [...], "AY": [...]}
--   p_stuck    "Stuck" cut-offs by status: {"in_progress": "2026-12-12T18:30:00Z", ...}
--              (the app works them out from STUCK_AFTER_DAYS, so the rule lives in one place)
create or replace function public.dashboard_data(p_today date, p_ct uuid, p_periods jsonb, p_stuck jsonb)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  v_me uuid := (select auth.uid());
  v_all boolean := public.has_perm('tasks_all');
  -- Without "See and work on all tasks": the person's own tasks only. Tasks
  -- they can open just because they review them are in 'review', nowhere else.
  v_ct compliance_types;
  v_periods text[] := '{}';
begin
  select * into v_ct from compliance_types
   where not is_deleted and frequency <> 'one-time'
   order by (id = p_ct) desc nulls last, (code = 'GSTR3B') desc, category, code
   limit 1;
  if v_ct.id is not null then
    v_periods := array(select jsonb_array_elements_text(
      p_periods -> (case when v_ct.frequency = 'annual' then v_ct.annual_label else v_ct.frequency end)));
  end if;

  return jsonb_build_object(
    'summary', public.dashboard_summary(p_today),
    'ct', v_ct.id,
    'users', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'role', role, 'active', active) order by name)
        from users where not is_deleted), '[]'),
    'types', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', id, 'code', code, 'name', name, 'category', category, 'frequency', frequency,
               'default_due_rule', default_due_rule, 'default_checklist', default_checklist,
               'annual_label', annual_label, 'requires_ack', requires_ack, 'is_deleted', is_deleted)
             order by category, code)
        from compliance_types where not is_deleted), '[]'),
    'tags', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'tag', t.tag, 'clients', t.clients) order by lower(t.tag), t.tag)
        from public.client_tags() t), '[]'),
    -- Follow-ups due today or earlier (same rule as the task filter ?due=followup).
    'follow_ups', coalesce((
      select jsonb_agg(x order by x->>'next_follow_up_on', x->>'title') from (
        select jsonb_build_object('id', t.id, 'title', t.title, 'next_follow_up_on', t.next_follow_up_on,
                 'assigned_to', t.assigned_to, 'clients', case when c.id is null then null else jsonb_build_object('name', c.name) end) x
          from tasks t left join clients c on c.id = t.client_id
         where not t.is_deleted and (v_all or t.assigned_to = v_me) and t.status = 'waiting_on_client' and t.next_follow_up_on <= p_today
         order by t.next_follow_up_on, t.title
         limit 20) f), '[]'),
    -- Stuck work (same rule as ?due=stuck): first 8 and how many in all.
    'stuck', (
      with m as (
        select t.*, c.id c_id, c.name c_name from tasks t left join clients c on c.id = t.client_id
         where not t.is_deleted and (v_all or t.assigned_to = v_me) and t.status_changed_at < (p_stuck ->> t.status::text)::timestamptz)
      select jsonb_build_object(
        'count', (select count(*) from m),
        'rows', coalesce((select jsonb_agg(x order by o, i) from (
          select jsonb_build_object('id', id, 'title', title, 'status', status, 'status_changed_at', status_changed_at,
                   'assigned_to', assigned_to, 'reviewer_id', reviewer_id,
                   'clients', case when c_id is null then null else jsonb_build_object('name', c_name) end) x,
                 status_changed_at o, id i
            from m order by status_changed_at, id limit 8) s), '[]'))),
    -- Ready for review by me or with no reviewer (same rule as ?due=review).
    'review', (
      with m as (
        select t.*, c.id c_id, c.name c_name from tasks t left join clients c on c.id = t.client_id
         where not t.is_deleted and t.status = 'ready_for_review' and (t.reviewer_id = v_me or t.reviewer_id is null))
      select jsonb_build_object(
        'count', (select count(*) from m),
        'rows', coalesce((select jsonb_agg(x order by o, i) from (
          select jsonb_build_object('id', id, 'title', title, 'status', status, 'status_changed_at', status_changed_at,
                   'assigned_to', assigned_to, 'reviewer_id', reviewer_id,
                   'clients', case when c_id is null then null else jsonb_build_object('name', c_name) end) x,
                 status_changed_at o, id i
            from m order by status_changed_at, id limit 8) s), '[]'))),
    -- Team capacity: open tasks of everyone, only for those who see all tasks.
    'capacity', case when v_all then coalesce((
      select jsonb_agg(jsonb_build_object('assigned_to', assigned_to, 'status', status, 'due_date', due_date))
        from (select assigned_to, status, due_date from tasks
               where not is_deleted and status in ('not_started', 'waiting_on_client', 'in_progress', 'ready_for_review')
               limit 10000) o), '[]') end,
    -- Status grid: the chosen compliance's tasks for the year...
    'grid_tasks', case when v_ct.id is null then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id, 'client_id', t.client_id, 'period_label', t.period_label, 'status', t.status,
               'due_date', t.due_date, 'gstin', t.gstin,
               'clients', case when c.id is null then null else jsonb_build_object(
                 'name', c.name, 'client_code', c.client_code, 'gstins', c.gstins, 'gstin_info', c.gstin_info, 'tags', c.tags) end))
        from (select * from tasks
               where not is_deleted and (v_all or assigned_to = v_me) and compliance_type_id = v_ct.id and period_label = any (v_periods)
               limit 10000) t
        left join clients c on c.id = t.client_id), '[]') end,
    -- ...and the clients it is mapped to (only for those who see all tasks).
    'grid_mappings', case when v_ct.id is null or not v_all then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object(
               'client_id', m.client_id, 'gstins', m.gstins,
               'clients', case when c.id is null then null else jsonb_build_object(
                 'name', c.name, 'client_code', c.client_code, 'active', c.active, 'is_deleted', c.is_deleted,
                 'gstins', c.gstins, 'gstin_info', c.gstin_info, 'tags', c.tags) end))
        from (select * from client_compliances
               where compliance_type_id = v_ct.id and not is_deleted and active
               limit 5000) m
        left join clients c on c.id = m.client_id), '[]') end
  );
end $$;
