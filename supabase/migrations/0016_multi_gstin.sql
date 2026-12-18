-- =====================================================================
-- Task Management App · Clients with more than one GSTIN
--   * clients.gstin_info: a short name and Monthly / QRMP for each GSTIN
--   * client_compliances.gstins: which GSTINs a GST compliance applies to
--     (filled in by itself: every GSTIN whose Monthly / QRMP fits)
--   * tasks.gstin: one GST task per GSTIN; the "one task per client +
--     compliance + period" rule now includes the GSTIN
--   * QRMP GSTR-3B: due on the 22nd for some states and the 24th for the
--     rest, read from the first two digits of the GSTIN
-- Run once in Supabase: SQL Editor > New query > paste > Run.
-- Safe to run more than once.
-- =====================================================================

-- ---------- New columns --------------------------------------------------------

alter table public.clients add column if not exists gstin_info jsonb not null default '{}'::jsonb;
alter table public.client_compliances add column if not exists gstins text[] not null default '{}';
alter table public.tasks add column if not exists gstin text;

-- ---------- Helpers --------------------------------------------------------------

-- Does a GST compliance fit a GSTIN's filing scheme ('monthly', 'qrmp' or blank)?
-- Monthly returns go to monthly GSTINs, QRMP returns and PMT-06 to QRMP ones;
-- anything else (GSTR-9, new types) to every GSTIN. Blank scheme fits all.
create or replace function public.gst_scheme_fits(p_code text, p_scheme text)
returns boolean language sql immutable as $$
  select case
    when upper(p_code) in ('GSTR1', 'GSTR3B') then coalesce(p_scheme, '') <> 'qrmp'
    when upper(p_code) in ('GSTR1Q', 'GSTR3BQ', 'PMT06') then coalesce(p_scheme, '') <> 'monthly'
    else true
  end
$$;

-- Days to add to the calendar date for this GSTIN. QRMP GSTR-3B is due on the
-- 22nd in Chhattisgarh, MP, Gujarat, Daman & Diu, Dadra & Nagar Haveli,
-- Maharashtra, Karnataka, Goa, Lakshadweep, Kerala, Tamil Nadu, Puducherry,
-- Andaman & Nicobar, Telangana and Andhra Pradesh (the calendar's date), and on
-- the 24th in every other state (state codes below).
create or replace function public.gst_due_shift(p_code text, p_gstin text)
returns integer language sql immutable as $$
  select case
    when upper(p_code) = 'GSTR3BQ'
     and left(coalesce(p_gstin, ''), 2) in ('01','02','03','04','05','06','07','08','09','10',
                                            '11','12','13','14','15','16','17','18','19','20',
                                            '21','38')
    then 2 else 0
  end
$$;

-- The GSTINs of a client that a GST compliance should apply to by default:
-- those whose scheme fits, or all of them if none fits.
create or replace function public.default_mapping_gstins(p_client uuid, p_type uuid)
returns text[] language sql stable security definer set search_path = public as $$
  with c as (select gstins, gstin_info from clients where id = p_client),
       t as (select code from compliance_types where id = p_type),
       fit as (
         select coalesce(array_agg(g order by ord), '{}') a
           from c, t, unnest(c.gstins) with ordinality u(g, ord)
          where gst_scheme_fits(t.code, c.gstin_info -> g ->> 'scheme')
       )
  select case when cardinality(fit.a) > 0 then fit.a else coalesce((select gstins from c), '{}') end
    from fit
$$;

-- ---------- Client: keep the GSTIN details tidy ----------------------------------
-- Only GSTINs the client has; name at most 40 characters; scheme monthly/qrmp.

create or replace function public.clients_tidy_gstin_info()
returns trigger language plpgsql as $$
begin
  new.gstin_info := coalesce((
    select jsonb_object_agg(g, jsonb_strip_nulls(jsonb_build_object(
             'label',  nullif(left(btrim(coalesce(new.gstin_info -> g ->> 'label', '')), 40), ''),
             'scheme', case when new.gstin_info -> g ->> 'scheme' in ('monthly', 'qrmp')
                            then new.gstin_info -> g ->> 'scheme' end)))
      from unnest(new.gstins) g
     where jsonb_typeof(coalesce(new.gstin_info, '{}'::jsonb)) = 'object'
  ), '{}'::jsonb);
  return new;
end $$;
drop trigger if exists clients_gstin_info on public.clients;
create trigger clients_gstin_info before insert or update on public.clients
  for each row execute function public.clients_tidy_gstin_info();

-- ---------- Mapping: GSTINs of a GST compliance -----------------------------------
-- Only the client's own GSTINs; left empty, every GSTIN that fits.
-- Non-GST compliances never carry GSTINs.

create or replace function public.client_compliances_gstins()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_gst boolean;
  v_client text[];
begin
  select category = 'GST' into v_gst from compliance_types where id = new.compliance_type_id;
  if not coalesce(v_gst, false) then
    new.gstins := '{}';
    return new;
  end if;
  select gstins into v_client from clients where id = new.client_id;
  new.gstins := coalesce((
    select array_agg(g order by array_position(v_client, g))
      from (select distinct g from unnest(coalesce(new.gstins, '{}')) g where g = any(v_client)) x
  ), '{}');
  if cardinality(new.gstins) = 0 then
    new.gstins := default_mapping_gstins(new.client_id, new.compliance_type_id);
  end if;
  return new;
end $$;
drop trigger if exists client_compliances_gstins on public.client_compliances;
create trigger client_compliances_gstins before insert or update of gstins, compliance_type_id, client_id
  on public.client_compliances
  for each row execute function public.client_compliances_gstins();

-- When a client's GSTINs change: a new GSTIN joins every GST mapping whose
-- compliance fits it; a removed one leaves them.
create or replace function public.clients_sync_mapping_gstins()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.gstins is distinct from old.gstins or new.gstin_info is distinct from old.gstin_info then
    update client_compliances cc
       set gstins = (
             select coalesce(array_agg(g order by array_position(new.gstins, g)), '{}')
               from unnest(new.gstins) g
              where g = any(cc.gstins)
                 or (not (g = any(coalesce(old.gstins, '{}')))
                     and gst_scheme_fits(t.code, new.gstin_info -> g ->> 'scheme'))
           )
      from compliance_types t
     where cc.client_id = new.id
       and t.id = cc.compliance_type_id
       and t.category = 'GST'
       and not cc.is_deleted;
  end if;
  return new;
end $$;
drop trigger if exists clients_sync_mapping_gstins on public.clients;
create trigger clients_sync_mapping_gstins after update of gstins, gstin_info on public.clients
  for each row execute function public.clients_sync_mapping_gstins();

-- ---------- Tasks: one per GSTIN ---------------------------------------------------

drop index if exists public.tasks_client_compliance_period_uniq;
create unique index if not exists tasks_client_compliance_period_gstin_uniq
  on public.tasks (firm_id, client_id, compliance_type_id, period_label, (coalesce(gstin, '')))
  where compliance_type_id is not null and not is_deleted;

-- A GST task added without a GSTIN gets the client's first one; a GSTIN the
-- client does not have, or on a non-GST task, is refused.
create or replace function public.tasks_check_gstin()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_gst boolean;
  v_client text[];
begin
  if tg_op = 'UPDATE' and new.gstin is not distinct from old.gstin
     and new.compliance_type_id is not distinct from old.compliance_type_id
     and new.client_id is not distinct from old.client_id then
    return new;
  end if;
  new.gstin := nullif(upper(btrim(new.gstin)), '');
  select category = 'GST' into v_gst from compliance_types where id = new.compliance_type_id;
  select gstins into v_client from clients where id = new.client_id;
  if not coalesce(v_gst, false) then
    if new.gstin is not null then
      raise exception 'Only a GST task can have a GSTIN';
    end if;
    return new;
  end if;
  if new.gstin is null then
    if tg_op = 'INSERT' then new.gstin := v_client[1]; end if;
  elsif not (new.gstin = any(coalesce(v_client, '{}'))) then
    raise exception 'GSTIN % is not one of this client''s GSTINs', new.gstin;
  end if;
  return new;
end $$;
drop trigger if exists tasks_check_gstin on public.tasks;
create trigger tasks_check_gstin before insert or update on public.tasks
  for each row execute function public.tasks_check_gstin();

-- ---------- Existing data -----------------------------------------------------------
-- GST mappings get the client's GSTINs (the trigger fills them in); GST tasks
-- of a client with GSTINs belong to its first GSTIN.

update public.client_compliances cc
   set gstins = '{}'
  from public.compliance_types t
 where t.id = cc.compliance_type_id and t.category = 'GST' and cardinality(cc.gstins) = 0;

update public.tasks x
   set gstin = c.gstins[1]
  from public.clients c, public.compliance_types t
 where c.id = x.client_id and t.id = x.compliance_type_id
   and t.category = 'GST' and x.gstin is null and cardinality(c.gstins) > 0;

-- Open QRMP GSTR-3B tasks of 24th states move to the 24th (no signed-in
-- user here, so the task guard allows it).
update public.tasks x
   set due_date = coalesce(d.extended_due_date, d.due_date) + public.gst_due_shift(t.code, x.gstin)
  from public.compliance_types t, public.due_dates d
 where t.id = x.compliance_type_id and t.code = 'GSTR3BQ'
   and d.firm_id = x.firm_id and d.compliance_type_id = x.compliance_type_id
   and d.period_label = x.period_label and not d.is_deleted
   and not x.is_deleted and x.status not in ('filed', 'not_applicable')
   and x.due_date = coalesce(d.extended_due_date, d.due_date)
   and public.gst_due_shift(t.code, x.gstin) <> 0;

-- ---------- Calendar changes move open tasks (as 0013, plus the state shift) --------

create or replace function public.save_due_date(p_id uuid, p_due_date date, p_extended_due_date date, p_notes text)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_row due_dates;
  v_code text;
  v_count integer;
begin
  if not has_perm('compliance_setup') then
    raise exception 'Your role is not allowed to change due dates';
  end if;
  select * into v_row from due_dates where id = p_id and firm_id = auth_firm_id() and not is_deleted;
  if v_row.id is null then
    raise exception 'Due date not found';
  end if;
  select code into v_code from compliance_types where id = v_row.compliance_type_id;
  -- counts every open task, not only the ones this person can see
  select count(*) into v_count from tasks t
   where t.firm_id = v_row.firm_id
     and t.compliance_type_id = v_row.compliance_type_id
     and t.period_label = v_row.period_label
     and not t.is_deleted
     and t.status not in ('filed', 'not_applicable')
     and t.due_date is distinct from coalesce(p_extended_due_date, p_due_date) + gst_due_shift(v_code, t.gstin);
  update due_dates
     set due_date = p_due_date, extended_due_date = p_extended_due_date, notes = nullif(btrim(p_notes), '')
   where id = p_id;
  return v_count;
end $$;

create or replace function public.sync_task_due_dates()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_code text;
begin
  if coalesce(new.extended_due_date, new.due_date) is distinct from coalesce(old.extended_due_date, old.due_date)
     and not new.is_deleted then
    select code into v_code from public.compliance_types where id = new.compliance_type_id;
    perform set_config('app.calendar_sync', 'on', true);
    update public.tasks t
       set due_date = coalesce(new.extended_due_date, new.due_date) + public.gst_due_shift(v_code, t.gstin)
     where t.firm_id = new.firm_id
       and t.compliance_type_id = new.compliance_type_id
       and t.period_label = new.period_label
       and not t.is_deleted
       and t.status not in ('filed', 'not_applicable')
       and t.due_date is distinct from coalesce(new.extended_due_date, new.due_date) + public.gst_due_shift(v_code, t.gstin);
    perform set_config('app.calendar_sync', 'off', true);
  end if;
  return new;
end $$;

-- ---------- Recurring engine: one task per GSTIN -------------------------------------

drop function if exists public.recurring_task_candidates(uuid, date, integer);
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
         coalesce(cc.assigned_to, c.default_staff_id),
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
     -- never twice: a task for this client, compliance, period and GSTIN, even a deleted one
     and not exists (
       select 1 from tasks x
        where x.firm_id = cc.firm_id and x.client_id = cc.client_id
          and x.compliance_type_id = cc.compliance_type_id and x.period_label = d.period_label
          and coalesce(x.gstin, '') = coalesce(g.gstin, '')
     )
$$;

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
    insert into tasks (firm_id, client_id, compliance_type_id, period_label, gstin, title,
                       assigned_to, due_date, priority, source, status)
    select cand.firm_id, cand.client_id, cand.compliance_type_id, cand.period_label, cand.gstin, cand.title,
           cand.assigned_to, cand.due_date, 'normal', 'recurring', 'not_started'
      from public.recurring_task_candidates(v_firm, v_today, p_days) cand
    on conflict (firm_id, client_id, compliance_type_id, period_label, (coalesce(gstin, '')))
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

-- ---------- Grants ---------------------------------------------------------------------

revoke execute on function public.recurring_task_candidates(uuid, date, integer) from public, anon, authenticated;
revoke execute on function public.default_mapping_gstins(uuid, uuid) from public, anon;
grant execute on function public.default_mapping_gstins(uuid, uuid) to authenticated;
grant execute on function public.gst_scheme_fits(text, text) to authenticated;
grant execute on function public.gst_due_shift(text, text) to authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select, insert, update on all tables in schema public to service_role;
    grant execute on all functions in schema public to service_role;
  end if;
end $$;
