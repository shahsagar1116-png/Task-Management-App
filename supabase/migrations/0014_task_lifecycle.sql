-- =====================================================================
-- Task Management App · Smoother task lifecycle
--
-- Run this whole file once in the Supabase SQL Editor. Safe to run again.
--
-- * tasks.status_changed_at: when the task last changed status, so the app
--   can show "in this stage for 6 days" and list work that is stuck.
--   Filled for existing tasks from the activity log.
-- * A partner or manager (anyone with "Mark tasks Filed") may file a task
--   straight from In progress when they did the work themselves. Staff work
--   still has to go through Ready for review.
-- * A task sent for review with no reviewer is given the firm's first
--   partner as reviewer, so every "Ready for review" task reaches someone
--   (the screen asks staff to pick a reviewer; this is the safety net).
-- =====================================================================

alter table public.tasks add column if not exists status_changed_at timestamptz;

update public.tasks t
   set status_changed_at = coalesce(
         (select max(a.at) from public.task_activity a
           where a.task_id = t.id and a.action in ('status_change', 'created')),
         t.created_at)
 where t.status_changed_at is null;

alter table public.tasks alter column status_changed_at set default now();
alter table public.tasks alter column status_changed_at set not null;

create index if not exists tasks_open_stage_idx on public.tasks (firm_id, status_changed_at)
  where not is_deleted and status in ('not_started', 'waiting_on_client', 'in_progress', 'ready_for_review');

create or replace function public.task_stage_time()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_reviewer uuid;
begin
  if tg_op = 'INSERT' then
    new.status_changed_at := now();
    return new;
  end if;
  if new.status is distinct from old.status then
    new.status_changed_at := now();
    -- Make sure a task waiting for review has someone to review it.
    if new.status = 'ready_for_review' and new.reviewer_id is null then
      select u.id into v_reviewer
        from users u
       where u.firm_id = new.firm_id and u.active and not u.is_deleted and u.role = 'partner'
       order by u.created_at
       limit 1;
      new.reviewer_id := v_reviewer;
    end if;
  else
    new.status_changed_at := old.status_changed_at;
  end if;
  return new;
end $$;
revoke execute on function public.task_stage_time() from public, anon, authenticated;

-- Runs before the notice trigger (after-trigger), so the reviewer is told.
drop trigger if exists tasks_stage_time on public.tasks;
create trigger tasks_stage_time before insert or update on public.tasks
  for each row execute function public.task_stage_time();

-- Allowed status moves: as before, plus In progress → Filed for whoever may file.
create or replace function public.task_transition_allowed(p_from text, p_to text, p_manager boolean)
returns boolean language sql immutable as $$
  select case
    when p_from = p_to then true
    when (p_from, p_to) in (('not_started', 'in_progress'),
                            ('not_started', 'waiting_on_client'),
                            ('in_progress', 'waiting_on_client'),
                            ('waiting_on_client', 'in_progress'),
                            ('in_progress', 'ready_for_review'),
                            ('ready_for_review', 'in_progress')) then true
    -- Only someone allowed to file closes a task.
    when p_from in ('ready_for_review', 'in_progress') and p_to = 'filed' then p_manager
    when p_to = 'not_applicable' and p_from not in ('filed', 'not_applicable') then p_manager
    -- Reopen a task closed by mistake.
    when p_from in ('filed', 'not_applicable') and p_to = 'in_progress' then p_manager
    else false
  end
$$;
