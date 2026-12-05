-- =====================================================================
-- Task Management App · Phase 4: manual tasks, statuses, activity log
--   * the status workflow of spec Section 7, enforced in the database
--   * "Waiting on client" needs a next follow-up date
--   * "Filed / Completed" needs an acknowledgement number for returns,
--     and saves the completion date
--   * "Not applicable" needs a reason
--   * new tasks get their compliance's document checklist
--   * faster task lists (indexes)
-- Run once in Supabase: SQL Editor > New query > paste > Run.
-- Safe to run more than once.
-- =====================================================================

-- ---------- New columns ----------------------------------------------------

-- Returns need an acknowledgement number when filed; payments do not.
-- (Set for the returns only when the column is first added, so re-running
-- this file never undoes a change made on the Compliances page.)
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'compliance_types'
                   and column_name = 'requires_ack') then
    alter table public.compliance_types add column requires_ack boolean not null default false;
    update public.compliance_types set requires_ack = true
     where code in ('GSTR1', 'GSTR1Q', 'GSTR3B', 'GSTR3BQ', 'GSTR9', 'TDSRET', 'TCSRET',
                    'ITR', 'ITRA', 'TAR', 'AOC4', 'MGT7');
  end if;
end $$;

-- Keep the seed for new firms in step.
create or replace function public.firms_seed_compliance_types()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform seed_compliance_types(new.id);
  update compliance_types set requires_ack = true
   where firm_id = new.id
     and code in ('GSTR1', 'GSTR1Q', 'GSTR3B', 'GSTR3BQ', 'GSTR9', 'TDSRET', 'TCSRET',
                  'ITR', 'ITRA', 'TAR', 'AOC4', 'MGT7');
  return new;
end $$;

alter table public.tasks add column if not exists next_follow_up_on date;
alter table public.tasks add column if not exists status_reason text;

alter table public.tasks drop constraint if exists tasks_title_not_blank;
alter table public.tasks add constraint tasks_title_not_blank check (btrim(title) <> '');

-- ---------- Indexes for the task list (5,000 tasks in under 2 seconds) ------

create index if not exists tasks_firm_due_idx on public.tasks (firm_id, due_date) where not is_deleted;
create index if not exists tasks_client_idx on public.tasks (client_id);
create index if not exists tasks_compliance_period_idx on public.tasks (compliance_type_id, period_label);
create index if not exists task_activity_task_at_idx on public.task_activity (task_id, at desc);

-- ---------- Status workflow (spec Section 7) -------------------------------

-- Is this status change allowed for the signed-in user's role?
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
    -- Only a partner or manager closes a task.
    when p_from = 'ready_for_review' and p_to = 'filed' then p_manager
    when p_to = 'not_applicable' and p_from not in ('filed', 'not_applicable') then p_manager
    -- A partner or manager may reopen a closed task (for example, filed by mistake).
    when p_from in ('filed', 'not_applicable') and p_to = 'in_progress' then p_manager
    else false
  end
$$;

create or replace function public.guard_task_changes()
returns trigger language plpgsql as $$
declare
  v_system  boolean := auth.uid() is null;          -- SQL Editor or the daily job
  v_manager boolean := v_system or public.is_partner_or_manager();
  v_needs_ack boolean;
begin
  new.title := btrim(new.title);
  new.acknowledgement_no := nullif(btrim(new.acknowledgement_no), '');
  new.status_reason := nullif(btrim(new.status_reason), '');

  if tg_op = 'INSERT' then
    if not v_system and new.status <> 'not_started' then
      raise exception 'A new task always starts as Not started';
    end if;
  elsif new.status is distinct from old.status and not v_system then
    if not public.task_transition_allowed(old.status, new.status, v_manager) then
      if new.status in ('filed', 'not_applicable') and not v_manager then
        raise exception 'Only a partner or manager can mark a task %',
          case new.status when 'filed' then 'Filed / Completed' else 'Not applicable' end;
      end if;
      raise exception 'A task cannot move from % to %', old.status, new.status;
    end if;
  end if;

  -- Staff may not reassign or move due dates of tasks set by the office.
  if tg_op = 'UPDATE' and not v_manager then
    if new.assigned_to is distinct from old.assigned_to then
      raise exception 'Only a partner or manager can reassign a task';
    end if;
    if new.due_date is distinct from old.due_date and old.source = 'recurring' then
      raise exception 'Only a partner or manager can change the due date of a recurring task';
    end if;
  end if;

  -- Rules for each status (only checked when the status changes).
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    if new.status = 'waiting_on_client' and new.next_follow_up_on is null then
      raise exception 'Enter the next follow-up date when a task is waiting on the client';
    end if;
    if new.status = 'not_applicable' and new.status_reason is null then
      raise exception 'Enter the reason why the task is not applicable';
    end if;
    if new.status = 'filed' then
      select requires_ack into v_needs_ack from public.compliance_types where id = new.compliance_type_id;
      if coalesce(v_needs_ack, false) and new.acknowledgement_no is null then
        raise exception 'Enter the acknowledgement number to mark this return filed';
      end if;
      new.completed_on := coalesce(new.completed_on, (now() at time zone 'Asia/Kolkata')::date);
    elsif new.status <> 'not_applicable' then
      new.completed_on := null;
    end if;
    if new.status <> 'not_applicable' then
      new.status_reason := null;  -- the reason belongs to "Not applicable" only
    end if;
  end if;
  return new;
end $$;

drop trigger if exists tasks_guard on public.tasks;
create trigger tasks_guard before insert or update on public.tasks
  for each row execute function public.guard_task_changes();

-- ---------- Activity log: keep the reason or acknowledgement with the change --

create or replace function public.log_task_activity()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into task_activity (firm_id, task_id, user_id, action, new_value)
    values (new.firm_id, new.id, auth.uid(), 'created', new.status);
    return new;
  end if;
  if new.status is distinct from old.status then
    insert into task_activity (firm_id, task_id, user_id, action, old_value, new_value, comment)
    values (new.firm_id, new.id, auth.uid(), 'status_change', old.status, new.status,
            case new.status
              when 'not_applicable' then 'Reason: ' || new.status_reason
              when 'filed' then 'Acknowledgement no.: ' || new.acknowledgement_no
              when 'waiting_on_client' then 'Next follow-up: ' || to_char(new.next_follow_up_on, 'DD-MM-YYYY')
            end);
  end if;
  if new.assigned_to is distinct from old.assigned_to then
    insert into task_activity (firm_id, task_id, user_id, action, old_value, new_value)
    values (new.firm_id, new.id, auth.uid(), 'reassigned', old.assigned_to::text, new.assigned_to::text);
  end if;
  if new.due_date is distinct from old.due_date then
    insert into task_activity (firm_id, task_id, user_id, action, old_value, new_value)
    values (new.firm_id, new.id, auth.uid(), 'due_date_change', old.due_date::text, new.due_date::text);
  end if;
  if new.is_deleted is distinct from old.is_deleted then
    insert into task_activity (firm_id, task_id, user_id, action)
    values (new.firm_id, new.id, auth.uid(), case when new.is_deleted then 'deleted' else 'restored' end);
  end if;
  return new;
end $$;

-- ---------- New tasks copy the compliance's document checklist --------------

create or replace function public.copy_task_checklist()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.compliance_type_id is not null then
    insert into task_documents (firm_id, task_id, document_name)
    select new.firm_id, new.id, d
      from compliance_types c, unnest(c.default_checklist) as d
     where c.id = new.compliance_type_id;
  end if;
  return new;
end $$;
drop trigger if exists tasks_checklist on public.tasks;
create trigger tasks_checklist after insert on public.tasks
  for each row execute function public.copy_task_checklist();

-- Received date follows the tick box.
create or replace function public.task_documents_received_on()
returns trigger language plpgsql as $$
begin
  new.document_name := btrim(new.document_name);
  if new.received and (tg_op = 'INSERT' or not old.received) then
    new.received_on := coalesce(new.received_on, (now() at time zone 'Asia/Kolkata')::date);
  elsif not new.received then
    new.received_on := null;
  end if;
  return new;
end $$;
drop trigger if exists task_documents_received on public.task_documents;
create trigger task_documents_received before insert or update on public.task_documents
  for each row execute function public.task_documents_received_on();

-- ---------- Grants (newer Supabase projects do not add these by themselves) --

grant usage on schema public to anon, authenticated;
grant select, insert, update on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.bootstrap_partner(text, text, text) from public, anon, authenticated;
revoke execute on function public.seed_compliance_types(uuid) from public, anon, authenticated;
