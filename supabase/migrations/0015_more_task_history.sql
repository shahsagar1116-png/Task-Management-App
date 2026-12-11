-- =====================================================================
-- Task Management App · Fuller task history
--
-- Run this whole file once in the Supabase SQL Editor. Safe to run again.
--
-- The task history ("Comments and history") already records status
-- changes, reassignment, due date changes and archive / unarchive. It now
-- also records, with who and when:
--   * title changes
--   * priority changes
--   * remarks changes
--   * reviewer changes
--   * ARN / acknowledgement no. corrections (outside of filing)
--   * "Filed on" date corrections
-- Recorded by the database, so every way of editing a task is covered.
-- =====================================================================

alter table public.task_activity drop constraint if exists task_activity_action_check;
alter table public.task_activity add constraint task_activity_action_check check (action in (
  'created', 'status_change', 'comment', 'reassigned', 'due_date_change', 'deleted', 'restored',
  'title_change', 'priority_change', 'remarks_change', 'reviewer_change', 'ack_change', 'filed_on_change'));

create or replace function public.log_task_activity()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_status_changed boolean;
begin
  if tg_op = 'INSERT' then
    insert into task_activity (firm_id, task_id, user_id, action, new_value)
    values (new.firm_id, new.id, auth.uid(), 'created', new.status);
    return new;
  end if;
  v_status_changed := new.status is distinct from old.status;
  if v_status_changed then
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
  if new.reviewer_id is distinct from old.reviewer_id then
    insert into task_activity (firm_id, task_id, user_id, action, old_value, new_value)
    values (new.firm_id, new.id, auth.uid(), 'reviewer_change', old.reviewer_id::text, new.reviewer_id::text);
  end if;
  if new.due_date is distinct from old.due_date then
    insert into task_activity (firm_id, task_id, user_id, action, old_value, new_value)
    values (new.firm_id, new.id, auth.uid(), 'due_date_change', old.due_date::text, new.due_date::text);
  end if;
  if new.title is distinct from old.title then
    insert into task_activity (firm_id, task_id, user_id, action, old_value, new_value)
    values (new.firm_id, new.id, auth.uid(), 'title_change', old.title, new.title);
  end if;
  if new.priority is distinct from old.priority then
    insert into task_activity (firm_id, task_id, user_id, action, old_value, new_value)
    values (new.firm_id, new.id, auth.uid(), 'priority_change', old.priority, new.priority);
  end if;
  if new.remarks is distinct from old.remarks then
    insert into task_activity (firm_id, task_id, user_id, action, old_value, new_value)
    values (new.firm_id, new.id, auth.uid(), 'remarks_change', old.remarks, new.remarks);
  end if;
  -- ARN and filing date: filing itself is in the status change above, so only
  -- later corrections are listed here.
  if not v_status_changed then
    if new.acknowledgement_no is distinct from old.acknowledgement_no then
      insert into task_activity (firm_id, task_id, user_id, action, old_value, new_value)
      values (new.firm_id, new.id, auth.uid(), 'ack_change', old.acknowledgement_no, new.acknowledgement_no);
    end if;
    if new.completed_on is distinct from old.completed_on then
      insert into task_activity (firm_id, task_id, user_id, action, old_value, new_value)
      values (new.firm_id, new.id, auth.uid(), 'filed_on_change', old.completed_on::text, new.completed_on::text);
    end if;
  end if;
  if new.is_deleted is distinct from old.is_deleted then
    insert into task_activity (firm_id, task_id, user_id, action)
    values (new.firm_id, new.id, auth.uid(), case when new.is_deleted then 'deleted' else 'restored' end);
  end if;
  return new;
end $$;
