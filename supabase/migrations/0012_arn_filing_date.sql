-- ARN (acknowledgement number) and filing date for filed tasks.
--
-- Run this whole file once in the Supabase SQL Editor. Safe to run again.
--
-- What it changes (the app already asked for the ARN when a return is marked
-- Filed; this closes the gaps):
--   * The filing date (completed_on) can be entered when marking a task Filed,
--     and cannot be a future date.
--   * Once a return is filed, its ARN cannot be cleared, and only a partner or
--     manager can change the ARN or filing date.
-- Which compliance types need an ARN is the "requires_ack" tick on each
-- compliance type (on by default for GST, TDS/TCS, income tax, tax audit and
-- ROC returns; off for payments and for new types you add yourself).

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
        raise exception 'Enter the ARN (acknowledgement number) to mark this return filed';
      end if;
      new.completed_on := coalesce(new.completed_on, (now() at time zone 'Asia/Kolkata')::date);
    elsif new.status <> 'not_applicable' then
      new.completed_on := null;
    end if;
    if new.status <> 'not_applicable' then
      new.status_reason := null;  -- the reason belongs to "Not applicable" only
    end if;
  elsif new.status = 'filed' then
    -- Already filed: only a partner or manager may change the ARN or filing date,
    -- and a return's ARN cannot be wiped out.
    if not v_manager and (new.acknowledgement_no is distinct from old.acknowledgement_no
                          or new.completed_on is distinct from old.completed_on) then
      raise exception 'Only a partner or manager can change the ARN or filing date of a filed task';
    end if;
    if old.acknowledgement_no is not null and new.acknowledgement_no is null then
      select requires_ack into v_needs_ack from public.compliance_types where id = new.compliance_type_id;
      if coalesce(v_needs_ack, false) then
        raise exception 'The ARN (acknowledgement number) of a filed return cannot be removed';
      end if;
    end if;
    new.completed_on := coalesce(new.completed_on, old.completed_on);
  end if;

  -- The filing date cannot be in the future.
  if new.status = 'filed' and new.completed_on > (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'The filing date cannot be in the future';
  end if;
  return new;
end $$;
