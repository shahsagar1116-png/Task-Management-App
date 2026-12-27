-- =====================================================================
-- Task Management App · Fixes before go-live (bug test of 27-12-2026)
--   * Adding or correcting a client's GSTIN no longer makes the daily job
--     create the same return a second time
--   * Removing the only GSTIN of a GST compliance switches that compliance
--     off, instead of moving it to the client's other GSTINs
--   * New recurring tasks never go to a person whose login is switched off
--   * Automatic reminders are not sent when no document is pending
-- Run once in Supabase: SQL Editor > New query > paste > Run.
-- Safe to run more than once. Changes functions only, no data.
-- =====================================================================

-- Is p_new a correction of p_old (a typing mistake put right) and not another
-- registration? Same state and at most 4 of the 15 characters different.
create or replace function public.gstin_is_correction(p_old text, p_new text)
returns boolean language sql immutable set search_path = public as $$
  select length(p_old) = 15 and length(p_new) = 15
     and left(p_old, 2) = left(p_new, 2)
     and (select count(*) from generate_series(1, 15) i
           where substr(p_old, i, 1) <> substr(p_new, i, 1)) <= 4
$$;

-- When a client's GSTINs change: a new GSTIN joins every GST mapping whose
-- compliance fits it; a removed one leaves them; a corrected one takes the old
-- one's place. Tasks already made follow, so none is made twice.
create or replace function public.clients_sync_mapping_gstins()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_removed text[];
  v_added   text[];
  v_from    text;  -- the mistyped GSTIN ...
  v_to      text;  -- ... and what it was corrected to
begin
  if new.gstins is not distinct from old.gstins and new.gstin_info is not distinct from old.gstin_info then
    return new;
  end if;

  select coalesce(array_agg(g), '{}') into v_removed
    from unnest(old.gstins) g where not (g = any(coalesce(new.gstins, '{}')));
  select coalesce(array_agg(g), '{}') into v_added
    from unnest(new.gstins) g where not (g = any(coalesce(old.gstins, '{}')));
  if cardinality(v_removed) = 1 and cardinality(v_added) = 1
     and gstin_is_correction(v_removed[1], v_added[1]) then
    v_from := v_removed[1];
    v_to   := v_added[1];
  end if;

  update client_compliances cc
     set gstins = n.gstins,
         -- its last GSTIN was removed: nothing left to file for
         active = cc.active and not (cardinality(cc.gstins) > 0 and cardinality(n.gstins) = 0
                                     and cardinality(new.gstins) > 0)
    from client_compliances m
    join compliance_types t on t.id = m.compliance_type_id and t.category = 'GST'
    cross join lateral (
      select coalesce(array_agg(g order by array_position(new.gstins, g)), '{}') as gstins
        from unnest(new.gstins) g
       where g = any(m.gstins)
          or (g = v_to and v_from = any(m.gstins))
          or (g = any(v_added) and g is distinct from v_to
              and gst_scheme_fits(t.code, new.gstin_info -> g ->> 'scheme'))
    ) n
   where cc.id = m.id
     and m.client_id = new.id
     and not m.is_deleted;

  -- Tasks of the mistyped GSTIN move to the corrected one; tasks made before
  -- the client had any GSTIN get the first one that fits.
  if v_to is not null or (cardinality(coalesce(old.gstins, '{}')) = 0 and cardinality(new.gstins) > 0) then
    perform set_config('app.calendar_sync', 'on', true);
    update tasks x
       set gstin = n.gstin,
           title = case when v_from is null then x.title else replace(x.title, v_from, v_to) end,
           due_date = case when x.status in ('filed', 'not_applicable') then x.due_date
                           else x.due_date + gst_due_shift(n.code, n.gstin) - gst_due_shift(n.code, x.gstin) end
      from (
        select k.id, t.code,
               coalesce(v_to, (default_mapping_gstins(new.id, k.compliance_type_id))[1]) as gstin
          from tasks k
          join compliance_types t on t.id = k.compliance_type_id and t.category = 'GST'
         where k.client_id = new.id and k.gstin is not distinct from v_from
      ) n
     where x.id = n.id
       and not exists (
         select 1 from tasks y
          where y.client_id = x.client_id and y.compliance_type_id = x.compliance_type_id
            and y.period_label = x.period_label and y.gstin = n.gstin and y.id <> x.id);
    perform set_config('app.calendar_sync', 'off', true);
  end if;
  return new;
end $$;

-- ---------- Recurring engine (as 0016, plus the two fixes) ---------------------------

create or replace function public.recurring_task_candidates(p_firm uuid, p_today date, p_days integer)
returns table (
  firm_id uuid, client_id uuid, compliance_type_id uuid, period_label text, gstin text,
  title text, assigned_to uuid, due_date date
)
language sql stable set search_path = public as $$
  select cc.firm_id, cc.client_id, cc.compliance_type_id, d.period_label, g.gstin,
         btrim(regexp_replace(t.name, '\s*\(.*?\)\s*', ' ', 'g')) || ' – ' || d.period_label
           || case when g.gstin is not null and cardinality(c.gstins) > 1
                   then ' – ' || coalesce(nullif(c.gstin_info -> g.gstin ->> 'label', ''), g.gstin)
                   else '' end,
         -- the mapping's person, else the client's default staff; never someone
         -- whose login has been switched off
         coalesce((select u.id from users u where u.id = cc.assigned_to and u.active and not u.is_deleted),
                  (select u.id from users u where u.id = c.default_staff_id and u.active and not u.is_deleted)),
         coalesce(d.extended_due_date, d.due_date) + gst_due_shift(t.code, g.gstin)
    from client_compliances cc
    join clients c          on c.id = cc.client_id and c.active and not c.is_deleted
    join compliance_types t on t.id = cc.compliance_type_id and not t.is_deleted and t.frequency <> 'one-time'
    join due_dates d        on d.firm_id = cc.firm_id and d.compliance_type_id = cc.compliance_type_id
                           and not d.is_deleted
    -- GST: one row per mapped GSTIN that the client still has; others: one row
    cross join lateral (
      select x as gstin
        from unnest(case when t.category = 'GST' and cardinality(cc.gstins) > 0
                         then cc.gstins else array[null::text] end) x
       where x is null or x = any(c.gstins)
    ) g
   where cc.active and not cc.is_deleted
     and (p_firm is null or cc.firm_id = p_firm)
     and coalesce(d.extended_due_date, d.due_date) + gst_due_shift(t.code, g.gstin)
         between p_today and p_today + p_days
     -- within the mapping's start and end period (spec M3)
     and coalesce(d.period_start, period_label_start(d.period_label))
         >= coalesce(period_label_start(cc.start_period), '-infinity'::date)
     and (nullif(btrim(cc.end_period), '') is null
          or coalesce(d.period_start, period_label_start(d.period_label)) <= period_label_start(cc.end_period))
     -- never twice: a task for this client, compliance, period and GSTIN, even a deleted
     -- one (no GSTIN on the mapping: a task for any GSTIN counts)
     and not exists (
       select 1 from tasks x
        where x.firm_id = cc.firm_id and x.client_id = cc.client_id
          and x.compliance_type_id = cc.compliance_type_id and x.period_label = d.period_label
          and (g.gstin is null or x.gstin = g.gstin)
     )
$$;

-- ---------- Automatic reminders (as 0009, only when something is pending) ------------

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
    -- the reminder lists what is still needed, so something must be pending
    and exists (select 1 from task_documents td
                 where td.task_id = t.id and not td.is_deleted and not td.received)
    and greatest(
          (select max((fu.sent_on at time zone 'Asia/Kolkata')::date)
             from follow_ups fu where fu.task_id = t.id and not fu.is_deleted),
          (select max((a.at at time zone 'Asia/Kolkata')::date)
             from task_activity a
            where a.task_id = t.id and a.action = 'status_change' and a.new_value = 'waiting_on_client'),
          (t.created_at at time zone 'Asia/Kolkata')::date
        ) <= d.today - f.auto_reminder_days;
$$;

-- ---------- Grants ---------------------------------------------------------------------

revoke execute on function public.recurring_task_candidates(uuid, date, integer) from public, anon, authenticated;
revoke execute on function public.due_auto_reminders(date) from public, anon, authenticated;
grant execute on function public.gstin_is_correction(text, text) to authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.gstin_is_correction(text, text) to service_role;
    grant execute on function public.recurring_task_candidates(uuid, date, integer) to service_role;
    grant execute on function public.due_auto_reminders(date) to service_role;
  end if;
end $$;
