-- =====================================================================
-- Task Management App · Work steps inside a task
--
-- Run this whole file once in the Supabase SQL Editor. Safe to run again.
--
-- A compliance can have a list of work steps (Monthly accounting: Bills
-- booking, Bank reco, Journals ...). Every new task of that compliance starts
-- with those steps, and the team ticks them off.
--
-- * compliance_steps: the standard list of each compliance.
-- * client_compliances.steps_off / steps_extra: what differs for one client
--   (standard steps left out, extra steps added).
-- * task_steps: the steps of one task: to do, done or not needed, with who and
--   when. Separate from task_documents, which is what the CLIENT must send.
-- * tasks.steps_total / steps_done: kept up to date here, for the task lists.
--   "Not needed" steps are left out of both numbers.
-- * A task cannot be sent for review or marked filed while a step is to do.
-- * Ticking the first step of a task that is Not started moves it to In progress.
-- Nothing changes until someone enters steps for a compliance or a task.
-- =====================================================================

-- ---------- Tables ------------------------------------------------------------

create table if not exists public.compliance_steps (
  id                  uuid primary key default gen_random_uuid(),
  firm_id             uuid not null references public.firms (id),
  compliance_type_id  uuid not null references public.compliance_types (id),
  name                text not null check (btrim(name) <> '' and length(name) <= 100),
  position            integer not null default 0,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  is_deleted          boolean not null default false
);
create index if not exists compliance_steps_type_idx on public.compliance_steps (compliance_type_id, position) where not is_deleted;

alter table public.client_compliances add column if not exists steps_off uuid[] not null default '{}';
alter table public.client_compliances add column if not exists steps_extra text[] not null default '{}';

create table if not exists public.task_steps (
  id          uuid primary key default gen_random_uuid(),
  firm_id     uuid not null references public.firms (id),
  task_id     uuid not null references public.tasks (id),
  name        text not null check (btrim(name) <> '' and length(name) <= 100),
  position    integer not null default 0,
  -- standard: from compliance_steps; client: an extra step of this client;
  -- task: added by hand on this task only.
  origin      text not null default 'task' check (origin in ('standard', 'client', 'task')),
  step_id     uuid references public.compliance_steps (id),
  state       text not null default 'pending' check (state in ('pending', 'done', 'not_needed')),
  done_by     uuid references public.users (id),
  done_at     timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  is_deleted  boolean not null default false
);
create index if not exists task_steps_task_idx on public.task_steps (task_id, position);

alter table public.tasks add column if not exists steps_total integer not null default 0;
alter table public.tasks add column if not exists steps_done integer not null default 0;

-- ---------- Who can see and change them ---------------------------------------

alter table public.compliance_steps enable row level security;
drop policy if exists compliance_steps_select on public.compliance_steps;
create policy compliance_steps_select on public.compliance_steps for select to authenticated
  using (firm_id = (select public.auth_firm_id()));
-- No insert or update rule: the list is saved through save_compliance_steps().

-- Same rules as the document checklist: seen with the task, changed by whoever
-- can work on it (a reviewer from Ready for review onwards).
alter table public.task_steps enable row level security;
drop policy if exists task_steps_select on public.task_steps;
create policy task_steps_select on public.task_steps for select to authenticated
  using ((firm_id = (select public.auth_firm_id())) and public.can_see_task(task_id));
drop policy if exists task_steps_insert on public.task_steps;
create policy task_steps_insert on public.task_steps for insert to authenticated
  with check ((firm_id = (select public.auth_firm_id())) and public.can_work_on_task(task_id));
drop policy if exists task_steps_update on public.task_steps;
create policy task_steps_update on public.task_steps for update to authenticated
  using ((firm_id = (select public.auth_firm_id())) and public.can_work_on_task(task_id))
  with check ((firm_id = (select public.auth_firm_id())) and public.can_work_on_task(task_id));

-- As 0013, with task_steps next to task_documents.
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
      when 'task_steps' then public.has_perm('tasks_archive')
      else public.is_partner()
    end;
    if not v_ok then
      raise exception 'Your role is not allowed to archive or unarchive this';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists compliance_steps_touch on public.compliance_steps;
create trigger compliance_steps_touch before update on public.compliance_steps
  for each row execute function public.touch_updated_at();
drop trigger if exists task_steps_touch on public.task_steps;
create trigger task_steps_touch before update on public.task_steps
  for each row execute function public.touch_updated_at();
drop trigger if exists task_steps_firm on public.task_steps;
create trigger task_steps_firm before insert on public.task_steps
  for each row execute function public.set_firm_id();
drop trigger if exists task_steps_soft_delete on public.task_steps;
create trigger task_steps_soft_delete before update on public.task_steps
  for each row execute function public.guard_soft_delete();

-- ---------- Rules for one step ---------------------------------------------------
-- app.steps_sync is 'on' only while the functions below copy steps into tasks.

create or replace function public.guard_task_step()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_person boolean := auth.uid() is not null and coalesce(current_setting('app.steps_sync', true), 'off') <> 'on';
begin
  new.name := btrim(new.name);
  if v_person then
    if exists (select 1 from tasks where id = new.task_id and status in ('filed', 'not_applicable')) then
      raise exception 'This task is closed. Reopen it to change its steps';
    end if;
    if tg_op = 'INSERT' then
      if exists (select 1 from task_steps where task_id = new.task_id and not is_deleted and lower(name) = lower(new.name)) then
        raise exception 'This step is already in the list';
      end if;
      new.origin := 'task';
      new.step_id := null;
      new.state := 'pending';
      -- after the standard steps and the client's own
      select greatest(coalesce(max(position), 0), 1999) + 1 into new.position from task_steps where task_id = new.task_id;
    else
      -- People change only the state (and, with the right role, remove a step).
      new.firm_id := old.firm_id; new.task_id := old.task_id; new.name := old.name;
      new.position := old.position; new.origin := old.origin; new.step_id := old.step_id;
    end if;
  end if;
  if new.state = 'pending' then
    new.done_by := null;
    new.done_at := null;
  elsif tg_op = 'INSERT' or new.state is distinct from old.state then
    new.done_by := auth.uid();
    new.done_at := now();
  else
    new.done_by := old.done_by;
    new.done_at := old.done_at;
  end if;
  return new;
end $$;
drop trigger if exists task_steps_guard on public.task_steps;
create trigger task_steps_guard before insert or update on public.task_steps
  for each row execute function public.guard_task_step();

-- History: who ticked, unticked, added or removed which step.
alter table public.task_activity drop constraint if exists task_activity_action_check;
alter table public.task_activity add constraint task_activity_action_check check (action in (
  'created', 'status_change', 'comment', 'reassigned', 'due_date_change', 'deleted', 'restored',
  'title_change', 'priority_change', 'remarks_change', 'reviewer_change', 'ack_change', 'filed_on_change',
  'step_done', 'step_not_needed', 'step_pending', 'step_added', 'step_removed'));

create or replace function public.log_task_step()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_action text;
begin
  if auth.uid() is null or coalesce(current_setting('app.steps_sync', true), 'off') = 'on' then
    return null;
  end if;
  if tg_op = 'INSERT' then
    v_action := 'step_added';
  elsif new.is_deleted and not old.is_deleted then
    v_action := 'step_removed';
  elsif new.state is distinct from old.state then
    v_action := 'step_' || new.state;
  else
    return null;
  end if;
  insert into task_activity (firm_id, task_id, user_id, action, new_value)
  values (new.firm_id, new.task_id, auth.uid(), v_action, new.name);
  return null;
end $$;
drop trigger if exists task_steps_activity on public.task_steps;
create trigger task_steps_activity after insert or update on public.task_steps
  for each row execute function public.log_task_step();

-- Keeps the task's two numbers right, and starts a task on its first tick.
create or replace function public.count_task_steps()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_task uuid := case when tg_op = 'DELETE' then old.task_id else new.task_id end;
  v_total integer;
  v_done integer;
  v_start boolean := false;
begin
  -- Lock first, count after: two people ticking at once are both counted.
  perform 1 from tasks where id = v_task for update;
  select count(*) filter (where state <> 'not_needed'), count(*) filter (where state = 'done')
    into v_total, v_done
    from task_steps where task_id = v_task and not is_deleted;
  if tg_op = 'UPDATE' then
    v_start := new.state = 'done' and old.state <> 'done';
  end if;
  perform set_config('app.steps_count', 'on', true);
  update tasks
     set steps_total = v_total, steps_done = v_done,
         status = case when v_start and status = 'not_started' then 'in_progress' else status end
   where id = v_task
     and (steps_total <> v_total or steps_done <> v_done or (v_start and status = 'not_started'));
  perform set_config('app.steps_count', 'off', true);
  return null;
end $$;
drop trigger if exists task_steps_count on public.task_steps;
create trigger task_steps_count after insert or update or delete on public.task_steps
  for each row execute function public.count_task_steps();

-- ---------- Rules for the task ----------------------------------------------------

create or replace function public.guard_task_steps_done()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_left integer;
begin
  if tg_op = 'INSERT' then
    new.steps_total := 0;
    new.steps_done := 0;
    return new;
  end if;
  if coalesce(current_setting('app.steps_count', true), 'off') <> 'on' then
    new.steps_total := old.steps_total;
    new.steps_done := old.steps_done;
  end if;
  if new.status is distinct from old.status and new.status in ('ready_for_review', 'filed') and auth.uid() is not null then
    select count(*) into v_left from task_steps where task_id = new.id and not is_deleted and state = 'pending';
    if v_left > 0 then
      raise exception '% still to do in this task. Tick or mark "Not needed" first',
        case when v_left = 1 then '1 step is' else v_left || ' steps are' end;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists tasks_steps_guard on public.tasks;
create trigger tasks_steps_guard before insert or update on public.tasks
  for each row execute function public.guard_task_steps_done();

-- ---------- From the compliance and client to the task -----------------------------

-- The steps a task of this client and compliance should have.
create or replace function public.task_step_list(p_client uuid, p_type uuid)
returns table (step_id uuid, name text, pos integer, origin text)
language sql stable security definer set search_path = public as $$
  with m as (
    select cc.steps_off, cc.steps_extra from client_compliances cc
     where cc.client_id = p_client and cc.compliance_type_id = p_type and cc.active and not cc.is_deleted
     limit 1
  )
  select s.id, s.name, s.position, 'standard'
    from compliance_steps s
   where s.compliance_type_id = p_type and not s.is_deleted
     and not exists (select 1 from m where s.id = any (m.steps_off))
  union all
  select null, btrim(e.name), 1000 + e.ord::integer, 'client'
    from m, unnest(m.steps_extra) with ordinality as e(name, ord)
   where btrim(e.name) <> ''
$$;

create or replace function public.copy_task_steps()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.compliance_type_id is not null then
    perform set_config('app.steps_sync', 'on', true);
    insert into task_steps (firm_id, task_id, name, position, origin, step_id)
    select new.firm_id, new.id, l.name, l.pos, l.origin, l.step_id
      from task_step_list(new.client_id, new.compliance_type_id) l;
    perform set_config('app.steps_sync', 'off', true);
  end if;
  return null;
end $$;
drop trigger if exists tasks_steps_copy on public.tasks;
create trigger tasks_steps_copy after insert on public.tasks
  for each row execute function public.copy_task_steps();

-- Brings tasks still being worked on (not in review, not closed) in line with
-- the list after it changed: adds missing steps, renames and reorders, and drops
-- steps that are no longer on the list unless someone already dealt with them.
-- Steps added by hand on a task are left alone. Returns how many tasks changed.
create or replace function public.sync_open_task_steps(p_firm uuid, p_type uuid, p_client uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare
  t record;
  v_n integer;
  v_rows integer;
  v_tasks integer := 0;
begin
  perform set_config('app.steps_sync', 'on', true);
  for t in
    select id, client_id from tasks
     where firm_id = p_firm and compliance_type_id = p_type and (p_client is null or client_id = p_client)
       and not is_deleted and status in ('not_started', 'waiting_on_client', 'in_progress')
     order by id for update
  loop
    v_rows := 0;
    delete from task_steps s
     where s.task_id = t.id and s.state = 'pending' and not s.is_deleted and s.origin <> 'task'
       and not exists (
         select 1 from task_step_list(t.client_id, p_type) l
          where l.origin = s.origin
            and case when s.origin = 'standard' then l.step_id = s.step_id else lower(l.name) = lower(s.name) end);
    get diagnostics v_n = row_count; v_rows := v_rows + v_n;

    update task_steps s set name = l.name, position = l.pos
      from task_step_list(t.client_id, p_type) l
     where s.task_id = t.id and l.origin = s.origin
       and case when s.origin = 'standard' then l.step_id = s.step_id else lower(l.name) = lower(s.name) end
       and (s.name <> l.name or s.position <> l.pos);
    get diagnostics v_n = row_count; v_rows := v_rows + v_n;

    -- A step someone removed from this one task (is_deleted) stays removed.
    insert into task_steps (firm_id, task_id, name, position, origin, step_id)
    select p_firm, t.id, l.name, l.pos, l.origin, l.step_id
      from task_step_list(t.client_id, p_type) l
     where not exists (
       select 1 from task_steps s
        where s.task_id = t.id
          and ((l.step_id is not null and s.step_id = l.step_id)
               or (lower(s.name) = lower(l.name) and (not s.is_deleted or s.origin = l.origin))));
    get diagnostics v_n = row_count; v_rows := v_rows + v_n;
    if v_rows > 0 then v_tasks := v_tasks + 1; end if;
  end loop;
  perform set_config('app.steps_sync', 'off', true);
  return v_tasks;
end $$;

-- Saves the standard steps of a compliance, in order.
--   p_steps  [{"id": "...", "name": "Bills booking"}, {"name": "Bank reco"}]
--            (with an id: that step, perhaps renamed or moved; steps left out are removed)
--   p_tasks  also change the open tasks already created
-- Returns how many tasks changed.
create or replace function public.save_compliance_steps(p_type uuid, p_steps jsonb, p_tasks boolean)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_firm uuid := auth_firm_id();
begin
  if not has_perm('compliance_setup') then
    raise exception 'Your role is not allowed to change compliance types';
  end if;
  if not exists (select 1 from compliance_types where id = p_type and firm_id = v_firm and not is_deleted) then
    raise exception 'Compliance type not found';
  end if;
  if jsonb_array_length(p_steps) > 30 then
    raise exception 'A compliance can have at most 30 steps';
  end if;
  if exists (select 1 from jsonb_array_elements(p_steps) e group by lower(btrim(e ->> 'name')) having count(*) > 1) then
    raise exception 'The same step is in the list twice';
  end if;

  update compliance_steps s set is_deleted = true
   where s.compliance_type_id = p_type and not s.is_deleted
     and not exists (select 1 from jsonb_array_elements(p_steps) e where e ->> 'id' = s.id::text);
  update compliance_steps s set name = btrim(e.v ->> 'name'), position = e.ord
    from jsonb_array_elements(p_steps) with ordinality as e(v, ord)
   where s.compliance_type_id = p_type and not s.is_deleted and e.v ->> 'id' = s.id::text
     and (s.name <> btrim(e.v ->> 'name') or s.position <> e.ord);
  insert into compliance_steps (firm_id, compliance_type_id, name, position)
  select v_firm, p_type, btrim(e.v ->> 'name'), e.ord
    from jsonb_array_elements(p_steps) with ordinality as e(v, ord)
   where not exists (
     select 1 from compliance_steps s
      where s.compliance_type_id = p_type and not s.is_deleted and s.id::text = e.v ->> 'id');

  return case when p_tasks then sync_open_task_steps(v_firm, p_type, null) else 0 end;
end $$;

-- After one client's steps changed (client page): the same for its open tasks.
create or replace function public.sync_client_steps(p_client uuid, p_type uuid)
returns integer language plpgsql security definer set search_path = public as $$
begin
  if not has_perm('compliance_mapping') then
    raise exception 'Your role is not allowed to change compliance mapping';
  end if;
  return sync_open_task_steps(auth_firm_id(), p_type, p_client);
end $$;

-- ---------- Grants ------------------------------------------------------------------
revoke all on public.compliance_steps, public.task_steps from anon, authenticated;
grant select on public.compliance_steps to authenticated;
grant select, insert, update on public.task_steps to authenticated;
revoke execute on function public.guard_task_step(), public.log_task_step(), public.count_task_steps(),
  public.guard_task_steps_done(), public.copy_task_steps(),
  public.task_step_list(uuid, uuid), public.sync_open_task_steps(uuid, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.save_compliance_steps(uuid, jsonb, boolean), public.sync_client_steps(uuid, uuid) from public, anon;
grant execute on function public.save_compliance_steps(uuid, jsonb, boolean), public.sync_client_steps(uuid, uuid) to authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select, insert, update on public.compliance_steps, public.task_steps to service_role;
  end if;
end $$;
