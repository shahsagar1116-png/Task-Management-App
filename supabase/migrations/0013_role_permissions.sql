-- =====================================================================
-- Task Management App · Editable role permissions
--
-- Run this whole file once in the Supabase SQL Editor. Safe to run again.
--
-- A partner can now choose what a Manager and a Staff member may do, on the
-- Users page ("What each role can do"). Nothing changes until a partner edits
-- a tick: the starting values are exactly the rules the app had before.
--
-- * role_permissions holds only the ticks a partner has changed; anything not
--   in it uses the starting value from default_permission().
-- * has_perm('...') answers "may the signed-in person do this?". A partner is
--   always allowed everything, so a partner can never lock the firm out.
-- * Managing users and firm settings stays partner-only and cannot be given
--   away (it is not one of the permissions).
-- * Every Row Level Security rule and database check that used to say
--   "partner or manager" now asks has_perm() instead.
-- =====================================================================

-- ---------- The list of permissions and their starting values ---------------

create or replace function public.permission_keys()
returns text[] language sql immutable as $$
  select array[
    'clients_edit', 'clients_export', 'clients_archive',
    'compliance_mapping', 'compliance_setup', 'generate_tasks', 'templates_edit',
    'tasks_all', 'tasks_assign', 'tasks_close', 'tasks_archive'
  ]
$$;

-- What each role could do before permissions became editable.
create or replace function public.default_permission(p_role text, p_perm text)
returns boolean language sql immutable as $$
  select case
    when p_role = 'partner' then true
    when p_role = 'manager' then p_perm not in ('clients_archive', 'tasks_archive')
    else false
  end
$$;

-- ---------- Table ------------------------------------------------------------

create table if not exists public.role_permissions (
  id          uuid primary key default gen_random_uuid(),
  firm_id     uuid not null references public.firms (id),
  role        text not null check (role in ('manager', 'staff')),
  permission  text not null check (permission = any (public.permission_keys())),
  allowed     boolean not null,
  updated_by  uuid references public.users (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  is_deleted  boolean not null default false,
  unique (firm_id, role, permission)
);

drop trigger if exists role_permissions_firm on public.role_permissions;
create trigger role_permissions_firm before insert on public.role_permissions
  for each row execute function public.set_firm_id();

create or replace function public.touch_role_permission()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end $$;
drop trigger if exists role_permissions_touch on public.role_permissions;
create trigger role_permissions_touch before insert or update on public.role_permissions
  for each row execute function public.touch_role_permission();

alter table public.role_permissions enable row level security;
drop policy if exists role_permissions_select on public.role_permissions;
create policy role_permissions_select on public.role_permissions for select to authenticated
  using (firm_id = (select public.auth_firm_id()));
drop policy if exists role_permissions_insert on public.role_permissions;
create policy role_permissions_insert on public.role_permissions for insert to authenticated
  with check (firm_id = (select public.auth_firm_id()) and (select public.is_partner()));
drop policy if exists role_permissions_update on public.role_permissions;
create policy role_permissions_update on public.role_permissions for update to authenticated
  using (firm_id = (select public.auth_firm_id()) and (select public.is_partner()))
  with check (firm_id = (select public.auth_firm_id()));

-- ---------- "May the signed-in person do this?" -----------------------------

-- One tick as saved (or its starting value), without the partner rule.
create or replace function public.role_tick(p_firm uuid, p_role text, p_perm text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(
    (select rp.allowed from role_permissions rp
      where rp.firm_id = p_firm and rp.role = p_role
        and rp.permission = p_perm and not rp.is_deleted),
    default_permission(p_role, p_perm))
$$;

-- Giving work to others only works for someone who also sees all tasks
-- (a task they hand over would otherwise vanish mid-save), so "tasks_assign"
-- counts only together with "tasks_all".
create or replace function public.has_perm(p_perm text)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when auth_role() is null then false
    when auth_role() = 'partner' then true
    when p_perm = 'tasks_assign' then role_tick(auth_firm_id(), auth_role(), 'tasks_assign')
                                      and role_tick(auth_firm_id(), auth_role(), 'tasks_all')
    else role_tick(auth_firm_id(), auth_role(), p_perm)
  end
$$;

-- The signed-in person's allowed permissions, for the screens.
create or replace function public.my_permissions()
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(k order by k), '{}')
  from unnest(permission_keys()) k
  where has_perm(k)
$$;

-- Partner: save one tick.
create or replace function public.set_role_permission(p_role text, p_perm text, p_allowed boolean)
returns void language plpgsql security invoker set search_path = public as $$
begin
  if not is_partner() then
    raise exception 'Only a partner can change what each role can do';
  end if;
  insert into role_permissions (firm_id, role, permission, allowed)
  values (auth_firm_id(), p_role, p_perm, p_allowed)
  on conflict (firm_id, role, permission)
  do update set allowed = excluded.allowed, is_deleted = false;
end $$;

-- ---------- Rules that follow the ticks --------------------------------------

-- Tasks a person can see: all of them with "tasks_all", otherwise their own.
create or replace function public.can_see_task(p_task_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from tasks t
    where t.id = p_task_id
      and t.firm_id = auth_firm_id()
      and (has_perm('tasks_all') or t.assigned_to = auth.uid())
  )
$$;

-- Archive / unarchive: clients and tasks follow their tick; everything else
-- stays partner-only.
create or replace function public.guard_soft_delete()
returns trigger language plpgsql as $$
declare
  v_ok boolean;
begin
  if new.is_deleted is distinct from old.is_deleted and auth.uid() is not null then
    v_ok := case tg_table_name
      when 'clients' then public.has_perm('clients_archive')
      when 'tasks' then public.has_perm('tasks_archive')
      when 'task_documents' then public.has_perm('tasks_archive')
      else public.is_partner()
    end;
    if not v_ok then
      raise exception 'Your role is not allowed to archive or unarchive this';
    end if;
  end if;
  return new;
end $$;

-- Clients
alter policy clients_insert on public.clients
  with check ((firm_id = (select public.auth_firm_id())) and (select public.has_perm('clients_edit')));
alter policy clients_update on public.clients
  using ((firm_id = (select public.auth_firm_id()))
         and ((select public.has_perm('clients_edit')) or (select public.has_perm('clients_archive'))))
  with check (firm_id = (select public.auth_firm_id()));

-- Archiving needs "clients_archive"; any other change to a client needs "clients_edit".
create or replace function public.guard_client_edit()
returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and not public.has_perm('clients_edit')
     and (to_jsonb(new) - 'is_deleted' - 'updated_at') is distinct from (to_jsonb(old) - 'is_deleted' - 'updated_at') then
    raise exception 'Your role is not allowed to edit clients';
  end if;
  return new;
end $$;
drop trigger if exists clients_guard_edit on public.clients;
create trigger clients_guard_edit before update on public.clients
  for each row execute function public.guard_client_edit();

-- Compliance mapping
alter policy client_compliances_insert on public.client_compliances
  with check ((firm_id = (select public.auth_firm_id())) and (select public.has_perm('compliance_mapping')));
alter policy client_compliances_update on public.client_compliances
  using ((firm_id = (select public.auth_firm_id())) and (select public.has_perm('compliance_mapping')))
  with check (firm_id = (select public.auth_firm_id()));

-- Compliance types, checklists and the due-date calendar
alter policy compliance_types_insert on public.compliance_types
  with check ((firm_id = (select public.auth_firm_id())) and (select public.has_perm('compliance_setup')));
alter policy compliance_types_update on public.compliance_types
  using ((firm_id = (select public.auth_firm_id())) and (select public.has_perm('compliance_setup')))
  with check (firm_id = (select public.auth_firm_id()));
alter policy due_dates_insert on public.due_dates
  with check ((firm_id = (select public.auth_firm_id())) and (select public.has_perm('compliance_setup')));
alter policy due_dates_update on public.due_dates
  using ((firm_id = (select public.auth_firm_id())) and (select public.has_perm('compliance_setup')))
  with check (firm_id = (select public.auth_firm_id()));
alter policy due_date_changes_select on public.due_date_changes
  using ((firm_id = (select public.auth_firm_id())) and (select public.has_perm('compliance_setup')));

-- Message templates
alter policy message_templates_insert on public.message_templates
  with check ((firm_id = (select public.auth_firm_id())) and (select public.has_perm('templates_edit')));
alter policy message_templates_update on public.message_templates
  using ((firm_id = (select public.auth_firm_id())) and (select public.has_perm('templates_edit')))
  with check (firm_id = (select public.auth_firm_id()));

-- Generate tasks log
alter policy task_generation_runs_select on public.task_generation_runs
  using ((firm_id = (select public.auth_firm_id())) and (select public.has_perm('generate_tasks')));

-- Tasks: see and work on all tasks with "tasks_all"; create for others with "tasks_assign".
alter policy tasks_select on public.tasks
  using ((firm_id = (select public.auth_firm_id()))
         and ((select public.has_perm('tasks_all')) or (assigned_to = (select auth.uid()))));
alter policy tasks_insert on public.tasks
  with check ((firm_id = (select public.auth_firm_id()))
              and ((select public.has_perm('tasks_assign')) or (assigned_to = (select auth.uid()))));
alter policy tasks_update on public.tasks
  using ((firm_id = (select public.auth_firm_id()))
         and ((select public.has_perm('tasks_all')) or (assigned_to = (select auth.uid()))))
  with check ((firm_id = (select public.auth_firm_id()))
              and ((select public.has_perm('tasks_all')) or (select public.has_perm('tasks_assign'))
                   or (assigned_to = (select auth.uid()))));

-- Follow-ups go with the tasks a person can see.
alter policy follow_ups_select on public.follow_ups
  using ((firm_id = (select public.auth_firm_id()))
         and ((select public.has_perm('tasks_all')) or ((task_id is not null) and public.can_see_task(task_id))));
alter policy follow_ups_insert on public.follow_ups
  with check ((firm_id = (select public.auth_firm_id())) and (sent_by = (select auth.uid()))
              and ((select public.has_perm('tasks_all')) or ((task_id is not null) and public.can_see_task(task_id))));
alter policy follow_ups_update on public.follow_ups
  using ((firm_id = (select public.auth_firm_id()))
         and ((select public.has_perm('tasks_all')) or (sent_by = (select auth.uid()))))
  with check (firm_id = (select public.auth_firm_id()));

-- Due-date calendar: save one entry (count of open tasks it moves)
create or replace function public.save_due_date(p_id uuid, p_due_date date, p_extended_due_date date, p_notes text)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_row due_dates;
  v_count integer;
begin
  if not has_perm('compliance_setup') then
    raise exception 'Your role is not allowed to change due dates';
  end if;
  select * into v_row from due_dates where id = p_id and firm_id = auth_firm_id() and not is_deleted;
  if v_row.id is null then
    raise exception 'Due date not found';
  end if;
  -- counts every open task, not only the ones this person can see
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

-- Calendar change moves every open task of that compliance and period, also
-- tasks the person editing the calendar cannot see. The flag lets the task
-- guard allow this one due-date change.
create or replace function public.sync_task_due_dates()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.extended_due_date, new.due_date) is distinct from coalesce(old.extended_due_date, old.due_date)
     and not new.is_deleted then
    perform set_config('app.calendar_sync', 'on', true);
    update public.tasks t
       set due_date = coalesce(new.extended_due_date, new.due_date)
     where t.firm_id = new.firm_id
       and t.compliance_type_id = new.compliance_type_id
       and t.period_label = new.period_label
       and not t.is_deleted
       and t.status not in ('filed', 'not_applicable')
       and t.due_date is distinct from coalesce(new.extended_due_date, new.due_date);
    perform set_config('app.calendar_sync', 'off', true);
  end if;
  return new;
end $$;

-- Generate tasks (same engine as 0007, permission "generate_tasks")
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
    if not has_perm('generate_tasks') then
      raise exception 'Your role is not allowed to generate tasks';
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

-- ---------- Task workflow -----------------------------------------------------
-- Same rules as 0012, with each "partner or manager" check split by permission:
--   tasks_close  : mark Filed / Not applicable, reopen, change ARN or filing date
--   tasks_assign : reassign, change the due date of a recurring task

create or replace function public.guard_task_changes()
returns trigger language plpgsql as $$
declare
  v_system  boolean := auth.uid() is null;          -- SQL Editor or the daily job
  v_close   boolean := v_system or public.has_perm('tasks_close');
  v_assign  boolean := v_system or public.has_perm('tasks_assign');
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
    if not public.task_transition_allowed(old.status, new.status, v_close) then
      if new.status in ('filed', 'not_applicable') and not v_close then
        raise exception 'Your role is not allowed to mark a task %',
          case new.status when 'filed' then 'Filed / Completed' else 'Not applicable' end;
      end if;
      raise exception 'A task cannot move from % to %', old.status, new.status;
    end if;
  end if;

  if tg_op = 'UPDATE' and not v_assign then
    if new.assigned_to is distinct from old.assigned_to then
      raise exception 'Your role is not allowed to reassign a task';
    end if;
    if new.due_date is distinct from old.due_date and old.source = 'recurring'
       and coalesce(current_setting('app.calendar_sync', true), 'off') <> 'on' then
      raise exception 'Your role is not allowed to change the due date of a recurring task';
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
    if not v_close and (new.acknowledgement_no is distinct from old.acknowledgement_no
                        or new.completed_on is distinct from old.completed_on) then
      raise exception 'Your role is not allowed to change the ARN or filing date of a filed task';
    end if;
    if old.acknowledgement_no is not null and new.acknowledgement_no is null then
      select requires_ack into v_needs_ack from public.compliance_types where id = new.compliance_type_id;
      if coalesce(v_needs_ack, false) then
        raise exception 'The ARN (acknowledgement number) of a filed return cannot be removed';
      end if;
    end if;
    new.completed_on := coalesce(new.completed_on, old.completed_on);
  end if;

  if new.status = 'filed' and new.completed_on > (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'The filing date cannot be in the future';
  end if;
  return new;
end $$;

-- ---------- Grants (newer Supabase projects do not add these by themselves) --
grant select, insert, update on public.role_permissions to authenticated;
grant execute on function public.permission_keys() to authenticated;
grant execute on function public.default_permission(text, text) to authenticated;
grant execute on function public.role_tick(uuid, text, text) to authenticated;
grant execute on function public.has_perm(text) to authenticated;
grant execute on function public.my_permissions() to authenticated;
grant execute on function public.set_role_permission(text, text, boolean) to authenticated;
