-- =====================================================================
-- Task Management App · A reviewer for each client
--
-- Run this whole file once in the Supabase SQL Editor. Safe to run again.
--
-- * clients.default_reviewer_id: who checks this client's work (a partner or
--   manager). Set on the client form or the "Reviewer" column of the Excel
--   import.
-- * New recurring tasks start with that reviewer.
-- * A task sent for review without a reviewer goes to the client's reviewer,
--   and only if there is none (or their login is off) to the firm's first
--   partner, as before.
-- Existing tasks are not changed.
-- =====================================================================

alter table public.clients add column if not exists default_reviewer_id uuid references public.users (id);
create index if not exists clients_default_reviewer_idx on public.clients (default_reviewer_id);

-- The client's reviewer, if that person can still review: login on, and a
-- partner or manager of the client's firm.
create or replace function public.client_reviewer(p_client uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select u.id
    from clients c
    join users u on u.id = c.default_reviewer_id and u.firm_id = c.firm_id
   where c.id = p_client and u.active and not u.is_deleted and u.role in ('partner', 'manager')
$$;
revoke execute on function public.client_reviewer(uuid) from public, anon, authenticated;

-- As 0014, plus the client's reviewer.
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
      new.reviewer_id := client_reviewer(new.client_id);
    end if;
    return new;
  end if;
  if new.status is distinct from old.status then
    new.status_changed_at := now();
    -- Make sure a task waiting for review has someone to review it.
    if new.status = 'ready_for_review' and new.reviewer_id is null then
      v_reviewer := client_reviewer(new.client_id);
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
