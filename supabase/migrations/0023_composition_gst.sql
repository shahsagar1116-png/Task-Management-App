-- =====================================================================
-- Task Management App · GST composition scheme
--   * a GSTIN can be Monthly, QRMP or Composition
--   * two new compliance types: CMP-08 (every quarter, due on the 18th of the
--     next month) and GSTR-4 (every year, due on 30 June), CGST Rule 62
--   * composition GSTINs do not get GSTR-1, GSTR-3B, PMT-06 or GSTR-9 by
--     default, and only composition GSTINs get CMP-08 and GSTR-4
-- Run once in Supabase: SQL Editor > New query > paste > Run.
-- Safe to run more than once. Existing clients and tasks are not changed.
-- =====================================================================

-- ---------- Which returns belong to which scheme -------------------------------
-- The same rules are in src/lib/gst.ts; change both together.

create or replace function public.gst_for_regular_only(p_code text)
returns boolean language sql immutable as $$
  select upper(p_code) in ('GSTR1', 'GSTR3B', 'GSTR1Q', 'GSTR3BQ', 'PMT06', 'GSTR9')
$$;

-- Is this return right for a composition / not composition GSTIN? CMP-08 and
-- GSTR-4 need the GSTIN to be set to Composition; blank counts as regular.
create or replace function public.gst_composition_fits(p_code text, p_scheme text)
returns boolean language sql immutable set search_path = public as $$
  select case
    when upper(p_code) in ('CMP08', 'GSTR4') then coalesce(p_scheme, '') = 'composition'
    when gst_for_regular_only(p_code) then coalesce(p_scheme, '') <> 'composition'
    else true
  end
$$;

create or replace function public.gst_scheme_fits(p_code text, p_scheme text)
returns boolean language sql immutable set search_path = public as $$
  select gst_composition_fits(p_code, p_scheme) and case
    when upper(p_code) in ('GSTR1', 'GSTR3B') then coalesce(p_scheme, '') <> 'qrmp'
    when upper(p_code) in ('GSTR1Q', 'GSTR3BQ', 'PMT06') then coalesce(p_scheme, '') <> 'monthly'
    else true
  end
$$;

-- The GSTINs a GST compliance applies to by default: those whose scheme fits.
-- If none fits, all of them (a monthly return ticked for a QRMP client), but
-- never across the composition / regular line.
create or replace function public.default_mapping_gstins(p_client uuid, p_type uuid)
returns text[] language sql stable security definer set search_path = public as $$
  with c as (select gstins, gstin_info from clients where id = p_client),
       t as (select code from compliance_types where id = p_type),
       g as (
         select u.g, u.ord,
                gst_scheme_fits(t.code, c.gstin_info -> u.g ->> 'scheme') as fits,
                gst_composition_fits(t.code, c.gstin_info -> u.g ->> 'scheme') as allowed
           from c, t, unnest(c.gstins) with ordinality u(g, ord)
       )
  select coalesce(array_agg(g.g order by g.ord) filter (where g.fits),
                  array_agg(g.g order by g.ord) filter (where g.allowed), '{}')
    from g
$$;

-- ---------- Client: "composition" is a valid scheme (else as 0016) ---------------

create or replace function public.clients_tidy_gstin_info()
returns trigger language plpgsql as $$
begin
  new.gstin_info := coalesce((
    select jsonb_object_agg(g, jsonb_strip_nulls(jsonb_build_object(
             'label',  nullif(left(btrim(coalesce(new.gstin_info -> g ->> 'label', '')), 40), ''),
             'scheme', case when new.gstin_info -> g ->> 'scheme' in ('monthly', 'qrmp', 'composition')
                            then new.gstin_info -> g ->> 'scheme' end)))
      from unnest(new.gstins) g
     where jsonb_typeof(coalesce(new.gstin_info, '{}'::jsonb)) = 'object'
  ), '{}'::jsonb);
  return new;
end $$;

-- ---------- GSTIN changes (as 0020, plus composition) ------------------------------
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
                            -- mapped before the client had a GSTIN, and it turned out to be composition
                            and not (cardinality(cc.gstins) = 0 and cardinality(new.gstins) > 0
                                     and gst_for_regular_only(n.code)
                                     and not exists (select 1 from unnest(new.gstins) g
                                                      where gst_composition_fits(n.code, new.gstin_info -> g ->> 'scheme')))
    from client_compliances m
    join compliance_types t on t.id = m.compliance_type_id and t.category = 'GST'
    cross join lateral (
      select t.code, coalesce(array_agg(g order by array_position(new.gstins, g)), '{}') as gstins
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


-- ---------- The two compliance types --------------------------------------------------
-- Due rules: "M+1:18" = 18th of the month after the quarter; "M+3:30" = 30 June
-- after the financial year. A type the firm already has (or archived) is left alone.

create or replace function public.seed_composition_types(p_firm_id uuid)
returns void language sql security definer set search_path = public as $$
  insert into compliance_types (firm_id, code, name, category, frequency, default_due_rule, annual_label, default_checklist, requires_ack)
  select p_firm_id, s.code, s.name, 'GST', s.frequency, s.rule, 'FY', s.checklist, true
    from (values
      ('CMP08', 'CMP-08 (composition)', 'quarterly', 'M+1:18',
         array['Sales summary for the quarter', 'Purchases liable to reverse charge', 'Tax payment challan']),
      ('GSTR4', 'GSTR-4 annual return (composition)', 'annual', 'M+3:30',
         array['Sales summary for the year', 'Purchase register', 'CMP-08 statements for all quarters'])
    ) as s(code, name, frequency, rule, checklist)
   where not exists (select 1 from compliance_types c where c.firm_id = p_firm_id and c.code = s.code)
$$;
revoke execute on function public.seed_composition_types(uuid) from public, anon, authenticated;

-- New firms get them too (as 0006, plus the last line).
create or replace function public.firms_seed_compliance_types()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform seed_compliance_types(new.id);
  update compliance_types set requires_ack = true
   where firm_id = new.id
     and code in ('GSTR1', 'GSTR1Q', 'GSTR3B', 'GSTR3BQ', 'GSTR9', 'TDSRET', 'TCSRET',
                  'ITR', 'ITRA', 'TAR', 'AOC4', 'MGT7');
  perform seed_composition_types(new.id);
  return new;
end $$;

select public.seed_composition_types(id) from public.firms where not is_deleted;

-- ---------- Grants ----------------------------------------------------------------------

grant execute on function public.gst_for_regular_only(text) to authenticated;
grant execute on function public.gst_composition_fits(text, text) to authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.gst_for_regular_only(text) to service_role;
    grant execute on function public.gst_composition_fits(text, text) to service_role;
  end if;
end $$;
