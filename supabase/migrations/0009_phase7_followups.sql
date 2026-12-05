-- =====================================================================
-- Task Management App · Phase 7: client follow-ups
--   * message_templates: editable follow-up messages in English and
--     Gujarati with fields like {client_name}, {period}, {documents},
--     {due_date} (spec F4). Partners and managers edit; everyone reads.
--   * follow_ups.sent_to: the WhatsApp number or email address used.
--   * log_follow_up(): logs a WhatsApp / email / call follow-up and, in the
--     same step, sets the task's next follow-up date (and can move it to
--     "Waiting on client"). Runs as the signed-in user, so Row Level
--     Security applies: staff log follow-ups on their own tasks only.
--   * Automatic email reminders (spec F7): firm setting on/off (off by
--     default), every N days (default 3), with a chosen template.
--     due_auto_reminders() lists the tasks the daily job should remind.
-- Safe to run more than once.
-- =====================================================================

-- ---------- Message templates (F4) -----------------------------------------

create table if not exists public.message_templates (
  id          uuid primary key default gen_random_uuid(),
  firm_id     uuid not null references public.firms (id),
  name        text not null check (btrim(name) <> ''),
  language    text not null default 'en' check (language in ('en', 'gu')),
  subject     text not null default '',
  body        text not null check (btrim(body) <> ''),
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  is_deleted  boolean not null default false
);
create unique index if not exists message_templates_firm_name_uniq
  on public.message_templates (firm_id, lower(name)) where not is_deleted;

drop trigger if exists message_templates_touch on public.message_templates;
create trigger message_templates_touch before update on public.message_templates
  for each row execute function public.touch_updated_at();
drop trigger if exists message_templates_firm on public.message_templates;
create trigger message_templates_firm before insert on public.message_templates
  for each row execute function public.set_firm_id();
drop trigger if exists message_templates_soft_delete on public.message_templates;
create trigger message_templates_soft_delete before update on public.message_templates
  for each row execute function public.guard_soft_delete();

alter table public.message_templates enable row level security;
drop policy if exists message_templates_select on public.message_templates;
create policy message_templates_select on public.message_templates for select to authenticated
  using (firm_id = public.auth_firm_id());
drop policy if exists message_templates_insert on public.message_templates;
create policy message_templates_insert on public.message_templates for insert to authenticated
  with check (firm_id = public.auth_firm_id() and public.is_partner_or_manager());
drop policy if exists message_templates_update on public.message_templates;
create policy message_templates_update on public.message_templates for update to authenticated
  using (firm_id = public.auth_firm_id() and public.is_partner_or_manager())
  with check (firm_id = public.auth_firm_id());

-- Starting templates for a firm (only adds ones it does not have yet).
create or replace function public.seed_message_templates(p_firm_id uuid)
returns void language sql security definer set search_path = public as $$
  insert into message_templates (firm_id, name, language, subject, body)
  select p_firm_id, t.name, t.language, t.subject, t.body
  from (values
    ('Request documents (English)', 'en',
     'Documents needed for {compliance} – {period}',
     E'Dear {client_name},\n\nFor your {compliance} for {period} (due on {due_date}), we still need the following:\n{documents}\n\nPlease send them at the earliest so we can file on time.\n\nThank you,\n{firm_name}'),
    ('Request documents (Gujarati)', 'gu',
     '{compliance} – {period} માટે દસ્તાવેજો',
     E'નમસ્તે {client_name},\n\nઆપના {period} ના {compliance} માટે (છેલ્લી તારીખ {due_date}) અમને હજી નીચેની વિગતો / દસ્તાવેજો મળ્યા નથી:\n{documents}\n\nસમયસર ફાઇલિંગ માટે કૃપા કરીને વહેલી તકે મોકલી આપશો.\n\nઆભાર,\n{firm_name}'),
    ('Reminder (English)', 'en',
     'Reminder: documents pending for {compliance} – {period}',
     E'Dear {client_name},\n\nThis is a gentle reminder. For your {compliance} for {period} (due on {due_date}), the following are still pending:\n{documents}\n\nPlease send them at the earliest.\n\nThank you,\n{firm_name}'),
    ('Reminder (Gujarati)', 'gu',
     'યાદી: {compliance} – {period} ના દસ્તાવેજો બાકી',
     E'નમસ્તે {client_name},\n\nઆ એક યાદી છે. આપના {period} ના {compliance} માટે (છેલ્લી તારીખ {due_date}) નીચેની વિગતો હજી બાકી છે:\n{documents}\n\nકૃપા કરીને વહેલી તકે મોકલી આપશો.\n\nઆભાર,\n{firm_name}')
  ) as t(name, language, subject, body)
  where not exists (
    select 1 from message_templates m
    where m.firm_id = p_firm_id and lower(m.name) = lower(t.name) and not m.is_deleted
  );
$$;
revoke execute on function public.seed_message_templates(uuid) from public, anon, authenticated;

select public.seed_message_templates(id) from public.firms where not is_deleted;

-- New firms get the starting templates too.
create or replace function public.firms_seed_templates()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.seed_message_templates(new.id);
  return new;
end $$;
drop trigger if exists firms_templates on public.firms;
create trigger firms_templates after insert on public.firms
  for each row execute function public.firms_seed_templates();

-- ---------- Automatic reminders setting (F7) -------------------------------

alter table public.firms add column if not exists auto_reminder_enabled boolean not null default false;
alter table public.firms add column if not exists auto_reminder_days integer not null default 3;
alter table public.firms add column if not exists auto_reminder_template_id uuid references public.message_templates (id);
alter table public.firms drop constraint if exists firms_auto_reminder_days_range;
alter table public.firms add constraint firms_auto_reminder_days_range check (auto_reminder_days between 1 and 30);

-- ---------- Follow-up log ---------------------------------------------------

alter table public.follow_ups add column if not exists sent_to text;
create index if not exists follow_ups_task_sent_idx on public.follow_ups (task_id, sent_on desc);

-- Log a follow-up on a task, and set when to follow up next (F2, F3, F5).
--   p_set_waiting: also move a Not started / In progress task to Waiting on client
-- Returns the task's status after the change.
create or replace function public.log_follow_up(
  p_task_id uuid,
  p_channel text,
  p_message text,
  p_sent_to text default null,
  p_client_response text default null,
  p_next_follow_up_on date default null,
  p_set_waiting boolean default false
)
returns text
language plpgsql security invoker set search_path = public as $$
declare
  v_task record;
begin
  if p_channel not in ('whatsapp', 'email', 'call') then
    raise exception 'Unknown follow-up channel %', p_channel;
  end if;

  -- Row Level Security: staff only find their own tasks here.
  select id, firm_id, client_id, status into v_task
  from tasks where id = p_task_id and not is_deleted;
  if not found then
    raise exception 'Task not found';
  end if;
  if v_task.client_id is null then
    raise exception 'This task has no client to follow up with';
  end if;

  insert into follow_ups (firm_id, task_id, client_id, channel, message, sent_by, sent_to,
                          client_response, next_follow_up_on)
  values (v_task.firm_id, v_task.id, v_task.client_id, p_channel,
          nullif(btrim(p_message), ''), auth.uid(), nullif(btrim(p_sent_to), ''),
          nullif(btrim(p_client_response), ''), p_next_follow_up_on);

  if p_next_follow_up_on is not null then
    if v_task.status = 'waiting_on_client' then
      update tasks set next_follow_up_on = p_next_follow_up_on where id = v_task.id;
    elsif p_set_waiting and v_task.status in ('not_started', 'in_progress') then
      update tasks set status = 'waiting_on_client', next_follow_up_on = p_next_follow_up_on
      where id = v_task.id;
      v_task.status := 'waiting_on_client';
    end if;
  end if;
  return v_task.status;
end $$;

revoke all on function public.log_follow_up(uuid, text, text, text, text, date, boolean) from public, anon;
grant execute on function public.log_follow_up(uuid, text, text, text, text, date, boolean) to authenticated;

-- Tasks the daily job should send an automatic email reminder for (F7):
-- firm has reminders on, task is Waiting on client, client is active and has
-- an email, and the last contact (any follow-up, or the move to Waiting on
-- client) was at least N days ago. For the daily job only (secret key).
create or replace function public.due_auto_reminders(p_today date default null)
returns table (
  task_id uuid,
  firm_id uuid,
  template_id uuid,
  days integer
)
language sql stable security definer set search_path = public as $$
  with d as (select coalesce(p_today, (now() at time zone 'Asia/Kolkata')::date) as today)
  select t.id, t.firm_id, f.auto_reminder_template_id, f.auto_reminder_days
  from tasks t
  join firms f on f.id = t.firm_id and not f.is_deleted and f.auto_reminder_enabled
  join clients c on c.id = t.client_id and not c.is_deleted and c.active
                and coalesce(btrim(c.email), '') <> ''
  cross join d
  where not t.is_deleted
    and t.status = 'waiting_on_client'
    and greatest(
          (select max((fu.sent_on at time zone 'Asia/Kolkata')::date)
             from follow_ups fu where fu.task_id = t.id and not fu.is_deleted),
          (select max((a.at at time zone 'Asia/Kolkata')::date)
             from task_activity a
            where a.task_id = t.id and a.action = 'status_change' and a.new_value = 'waiting_on_client'),
          (t.created_at at time zone 'Asia/Kolkata')::date
        ) <= d.today - f.auto_reminder_days;
$$;

revoke all on function public.due_auto_reminders(date) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.due_auto_reminders(date) to service_role;
    grant select, insert, update on public.message_templates to service_role;
  end if;
end $$;

-- ---------- Grants (newer Supabase projects do not add these by themselves) --

grant select, insert, update on public.message_templates to authenticated;
