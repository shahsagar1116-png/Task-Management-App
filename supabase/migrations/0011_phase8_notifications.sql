-- =====================================================================
-- Task Management App · Phase 8: daily emails and in-app notices
--   * notifications: in-app notices (spec N3). Made by the database when
--     someone else assigns you a task, sends your task back from review,
--     or puts a task you review into "Ready for review". Each person sees
--     and marks read only their own.
--   * firms.morning_emails_enabled: the 8 AM emails on or off (on by default).
--   * morning_email_log: one row per person per day, so the 8 AM emails are
--     never sent twice (spec N1, N2).
--   * morning_digest(): the open tasks and firm counts the 8 AM emails
--     list, worked out in the database. Only the daily job may run it.
-- Safe to run more than once.
-- =====================================================================

-- ---------- In-app notices (N3) ---------------------------------------------

create table if not exists public.notifications (
  id          uuid primary key default gen_random_uuid(),
  firm_id     uuid not null references public.firms (id),
  user_id     uuid not null references public.users (id),
  task_id     uuid references public.tasks (id),
  kind        text not null check (kind in ('assigned', 'sent_back', 'review')),
  message     text not null,
  actor_id    uuid references public.users (id),
  read_at     timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  is_deleted  boolean not null default false
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc)
  where not is_deleted;
create index if not exists notifications_unread_idx on public.notifications (user_id)
  where not is_deleted and read_at is null;
create index if not exists notifications_task_idx on public.notifications (task_id);
create index if not exists notifications_firm_idx on public.notifications (firm_id);

drop trigger if exists notifications_touch on public.notifications;
create trigger notifications_touch before update on public.notifications
  for each row execute function public.touch_updated_at();

alter table public.notifications enable row level security;
drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications for select to authenticated
  using (firm_id = (select public.auth_firm_id()) and user_id = (select auth.uid()));
drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications for update to authenticated
  using (firm_id = (select public.auth_firm_id()) and user_id = (select auth.uid()))
  with check (firm_id = (select public.auth_firm_id()) and user_id = (select auth.uid()));

-- People only read their notices and mark them read; the database writes them.
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

create or replace function public.notify_task_changes()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_name  text;
  v_title text := new.title;
begin
  if new.is_deleted then
    return new;
  end if;
  -- Tasks made by the daily job (no one signed in) do not make notices;
  -- the 8 AM email lists them.
  if v_actor is null then
    return new;
  end if;
  select name into v_name from users where id = v_actor;
  v_name := coalesce(v_name, 'Someone');

  -- Assigned to you by someone else.
  if new.assigned_to is not null and new.assigned_to <> v_actor
     and (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to) then
    insert into notifications (firm_id, user_id, task_id, kind, message, actor_id)
    values (new.firm_id, new.assigned_to, new.id, 'assigned',
            v_name || ' assigned you a task: ' || v_title, v_actor);
  end if;

  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    -- Sent back from review for correction.
    if old.status = 'ready_for_review' and new.status = 'in_progress'
       and new.assigned_to is not null and new.assigned_to <> v_actor then
      insert into notifications (firm_id, user_id, task_id, kind, message, actor_id)
      values (new.firm_id, new.assigned_to, new.id, 'sent_back',
              v_name || ' sent back your task for correction: ' || v_title, v_actor);
    end if;
    -- Ready for the reviewer to check (spec section 7).
    if new.status = 'ready_for_review'
       and new.reviewer_id is not null and new.reviewer_id <> v_actor then
      insert into notifications (firm_id, user_id, task_id, kind, message, actor_id)
      values (new.firm_id, new.reviewer_id, new.id, 'review',
              v_name || ' marked a task ready for your review: ' || v_title, v_actor);
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.notify_task_changes() from public, anon, authenticated;

drop trigger if exists tasks_notify on public.tasks;
create trigger tasks_notify after insert or update on public.tasks
  for each row execute function public.notify_task_changes();

-- ---------- 8 AM emails (N1, N2) --------------------------------------------

alter table public.firms add column if not exists morning_emails_enabled boolean not null default true;

create table if not exists public.morning_email_log (
  id          uuid primary key default gen_random_uuid(),
  firm_id     uuid not null references public.firms (id),
  user_id     uuid not null references public.users (id),
  kind        text not null check (kind in ('staff', 'partner')),
  sent_for    date not null,
  status      text not null default 'sending' check (status in ('sending', 'sent', 'failed')),
  sent_to     text,
  error       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  is_deleted  boolean not null default false,
  unique (user_id, kind, sent_for)
);
create index if not exists morning_email_log_firm_idx on public.morning_email_log (firm_id, sent_for desc);

drop trigger if exists morning_email_log_touch on public.morning_email_log;
create trigger morning_email_log_touch before update on public.morning_email_log
  for each row execute function public.touch_updated_at();

alter table public.morning_email_log enable row level security;
drop policy if exists morning_email_log_select on public.morning_email_log;
create policy morning_email_log_select on public.morning_email_log for select to authenticated
  using (firm_id = (select public.auth_firm_id()) and (select public.is_partner_or_manager()));
revoke all on public.morning_email_log from anon, authenticated;
grant select on public.morning_email_log to authenticated;

-- Everything the 8 AM emails need for one firm, in one call:
--   counts    the dashboard counts (same rules as dashboard_summary)
--   tasks     open tasks that are overdue or due within 7 days, with client
--             and assignee, oldest due date first
--   users     active people of the firm with their role and email
create or replace function public.morning_digest(p_firm_id uuid, p_today date default null)
returns jsonb
language sql stable security definer set search_path = public as $$
  with d as (
    select coalesce(p_today, (now() at time zone 'Asia/Kolkata')::date) as today
  ), w as (
    select today,
           today + (7 - extract(isodow from today)::int) as week_end,
           date_trunc('month', today)::date as month_start
    from d
  ), t as (
    select tk.*,
           tk.status in ('not_started', 'waiting_on_client', 'in_progress', 'ready_for_review') as is_open
    from tasks tk
    where tk.firm_id = p_firm_id and not tk.is_deleted
  )
  select jsonb_build_object(
    'today', w.today,
    'counts', jsonb_build_object(
      'overdue', (select count(*) from t where is_open and due_date < w.today),
      'due_this_week', (select count(*) from t where is_open and due_date between w.today and w.week_end),
      'waiting_on_client', (select count(*) from t where status = 'waiting_on_client'),
      'ready_for_review', (select count(*) from t where status = 'ready_for_review'),
      'completed_this_month', (select count(*) from t where status = 'filed' and completed_on between w.month_start and w.today),
      'follow_ups_today', (select count(*) from t where status = 'waiting_on_client' and next_follow_up_on <= w.today)
    ),
    'tasks', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id, 'title', t.title, 'status', t.status, 'due_date', t.due_date,
               'assigned_to', t.assigned_to, 'client_name', c.name,
               'next_follow_up_on', t.next_follow_up_on)
             order by t.due_date, c.name, t.title)
      from t left join clients c on c.id = t.client_id
      where t.is_open and t.due_date <= w.today + 7
    ), '[]'::jsonb),
    'users', coalesce((
      select jsonb_agg(jsonb_build_object('id', u.id, 'name', u.name, 'email', u.email, 'role', u.role)
             order by u.name)
      from users u
      where u.firm_id = p_firm_id and u.active and not u.is_deleted
    ), '[]'::jsonb)
  )
  from w;
$$;
revoke execute on function public.morning_digest(uuid, date) from public, anon, authenticated;

-- The daily job signs in with the secret key (the service_role).
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select, insert, update on public.notifications, public.morning_email_log to service_role;
    grant execute on function public.morning_digest(uuid, date) to service_role;
  end if;
end $$;
