-- =====================================================================
-- Task Management App · A reviewer for each compliance, and in bulk
--
-- Run this whole file once in the Supabase SQL Editor. Safe to run again.
--
-- * client_compliances.reviewer_id: who checks this compliance for this
--   client (a partner or manager). Blank = the client's own reviewer.
-- * New recurring tasks start with that person, else the client's reviewer.
--   The same order is used when a task is sent for review without a reviewer
--   (then the firm's first partner, as before).
-- * set_reviewers(): changes the reviewer of many clients in one step, and of
--   their open tasks if asked.
-- Nothing changes until someone sets a reviewer for a compliance.
-- =====================================================================

alter table public.client_compliances add column if not exists reviewer_id uuid references public.users (id);
create index if not exists client_compliances_reviewer_idx on public.client_compliances (reviewer_id);

-- Who reviews this client's work for this compliance: the compliance's own
-- reviewer if that person can still review (login on, partner or manager of
-- the same firm), else the client's reviewer (0022).
create or replace function public.task_reviewer(p_client uuid, p_type uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select coalesce(
    (select u.id
       from client_compliances cc
       join users u on u.id = cc.reviewer_id and u.firm_id = cc.firm_id
      where cc.client_id = p_client and cc.compliance_type_id = p_type
        and cc.active and not cc.is_deleted
        and u.active and not u.is_deleted and u.role in ('partner', 'manager')
      limit 1),
    client_reviewer(p_client))
$$;
revoke execute on function public.task_reviewer(uuid, uuid) from public, anon, authenticated;

-- As 0022, with the compliance's reviewer first.
create or replace function public.task_stage_time()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_reviewer uuid;
begin
  if tg_op = 'INSERT' then
    new.status_changed_at := now();
    -- Tasks made by the engine; the New task form fills the reviewer itself,
    -- so choosing "None" there is respected.
    if new.source = 'recurring' and new.reviewer_id is null then
      new.reviewer_id := task_reviewer(new.client_id, new.compliance_type_id);
    end if;
    return new;
  end if;
  if new.status is distinct from old.status then
    new.status_changed_at := now();
    -- Make sure a task waiting for review has someone to review it.
    if new.status = 'ready_for_review' and new.reviewer_id is null then
      v_reviewer := task_reviewer(new.client_id, new.compliance_type_id);
      if v_reviewer is null then
        select u.id into v_reviewer
          from users u
         where u.firm_id = new.firm_id and u.active and not u.is_deleted and u.role = 'partner'
         order by u.created_at
         limit 1;
      end if;
      new.reviewer_id := v_reviewer;
    end if;
  else
    new.status_changed_at := old.status_changed_at;
  end if;
  return new;
end $$;
revoke execute on function public.task_stage_time() from public, anon, authenticated;

-- Change the reviewer of many clients in one step.
--   p_types     compliances to change; null = the clients' own reviewer
--   p_reviewer  the new reviewer; null = "use the client's reviewer" for
--               compliances, "nobody" for the clients' own reviewer
--   p_tasks     also change open tasks: of those compliances, or (own
--               reviewer) every task whose compliance has no reviewer of its own
-- Runs as the signed-in person, so Row Level Security limits the rows.
-- Returns how many settings and how many tasks really changed.
create or replace function public.set_reviewers(p_clients uuid[], p_types uuid[], p_reviewer uuid, p_tasks boolean)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare
  v_firm uuid := auth_firm_id();
  v_changed integer := 0;
  v_tasks integer := 0;
begin
  if p_types is null and not has_perm('clients_edit') then
    raise exception 'Your role is not allowed to edit clients';
  end if;
  if p_types is not null and not has_perm('compliance_mapping') then
    raise exception 'Your role is not allowed to change compliance mapping';
  end if;
  if p_tasks and not has_perm('tasks_assign') then
    raise exception 'Your role is not allowed to change who reviews a task';
  end if;
  if p_reviewer is not null and not exists (
    select 1 from users u where u.id = p_reviewer and u.firm_id = v_firm
       and u.active and not u.is_deleted and u.role in ('partner', 'manager')) then
    raise exception 'The reviewer must be an active partner or manager';
  end if;

  if p_types is null then
    update clients c set default_reviewer_id = p_reviewer
     where c.id = any(p_clients) and c.firm_id = v_firm and not c.is_deleted
       and c.default_reviewer_id is distinct from p_reviewer;
  else
    update client_compliances cc set reviewer_id = p_reviewer
     where cc.client_id = any(p_clients) and cc.compliance_type_id = any(p_types)
       and cc.firm_id = v_firm and cc.active and not cc.is_deleted
       and cc.reviewer_id is distinct from p_reviewer;
  end if;
  get diagnostics v_changed = row_count;

  if p_tasks then
    with want as (
      select t.id,
             -- a task already waiting for review keeps its reviewer rather than having none
             coalesce(p_reviewer,
                      case when p_types is not null then
                        (select u.id from clients c join users u on u.id = c.default_reviewer_id and u.firm_id = c.firm_id
                          where c.id = t.client_id and u.active and not u.is_deleted and u.role in ('partner', 'manager'))
                      end,
                      case when t.status = 'ready_for_review' then t.reviewer_id end) as reviewer
        from tasks t
       where t.client_id = any(p_clients) and t.firm_id = v_firm and not t.is_deleted
         and t.status not in ('filed', 'not_applicable')
         and case when p_types is not null then t.compliance_type_id = any(p_types)
                  else not exists (
                    select 1 from client_compliances cc
                     where cc.client_id = t.client_id and cc.compliance_type_id = t.compliance_type_id
                       and cc.active and not cc.is_deleted and cc.reviewer_id is not null)
             end
    )
    update tasks t set reviewer_id = want.reviewer
      from want
     where t.id = want.id and t.reviewer_id is distinct from want.reviewer;
    get diagnostics v_tasks = row_count;
  end if;
  return jsonb_build_object('changed', v_changed, 'tasks', v_tasks);
end $$;
revoke execute on function public.set_reviewers(uuid[], uuid[], uuid, boolean) from public, anon;
grant execute on function public.set_reviewers(uuid[], uuid[], uuid, boolean) to authenticated;
