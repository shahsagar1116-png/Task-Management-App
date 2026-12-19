-- Speed: each page gets its data in one request instead of many.
--
-- After about 30 seconds without use, the database's web connections close,
-- and every separate request that opens one again waits about half a second.
-- Pages used to make 8 to 13 separate requests (in two or three rounds), so
-- these functions return a page's data in one go. All run as the signed-in
-- user (security invoker), so Row Level Security still decides what comes back.

-- The signed-in person, their firm's name, what they may do, and their unread
-- notice count. Null when not signed in, not set up, or deactivated.
create or replace function public.app_context()
returns jsonb language sql stable security invoker set search_path = public as $$
  select case when u.id is null then null else jsonb_build_object(
    'user', jsonb_build_object(
      'id', u.id, 'firm_id', u.firm_id, 'name', u.name, 'email', u.email, 'mobile', u.mobile,
      'role', u.role, 'active', u.active, 'created_at', u.created_at),
    'firm_name', (select f.name from firms f where f.id = u.firm_id),
    'perms', to_jsonb(public.my_permissions()),
    'unread', (select count(*) from notifications n where not n.is_deleted and n.read_at is null)
  ) end
  from (select 1) one
  left join users u on u.id = (select auth.uid()) and not u.is_deleted
$$;

-- The pick lists a page needs (people, clients, tags, compliance types), each
-- only when asked for, in the same order the separate requests used.
create or replace function public.page_lists(
  p_users boolean default false,
  p_clients boolean default false,
  p_tags boolean default false,
  p_types boolean default false,
  p_staff boolean default false
)
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'users', case when p_users then coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'role', role, 'active', active) order by name)
        from users where not is_deleted), '[]') end,
    'staff', case when p_staff then coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'email', email, 'active', active) order by name)
        from users where not is_deleted), '[]') end,
    'clients', case when p_clients then coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'client_code', client_code, 'default_staff_id', default_staff_id) order by name)
        from (select * from clients where not is_deleted and active order by name limit 5000) c), '[]') end,
    'tags', case when p_tags then coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'tag', t.tag, 'clients', t.clients) order by lower(t.tag), t.tag)
        from public.client_tags() t), '[]') end,
    'types', case when p_types then coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', id, 'code', code, 'name', name, 'category', category, 'frequency', frequency,
               'default_due_rule', default_due_rule, 'default_checklist', default_checklist,
               'annual_label', annual_label, 'requires_ack', requires_ack, 'is_deleted', is_deleted)
             order by category, code)
        from compliance_types where not is_deleted), '[]') end
  )
$$;

-- Everything the dashboard shows, in one request.
--   p_ct       compliance chosen for the status grid (null: GSTR-3B, else the first)
--   p_periods  the grid's periods for the chosen year, by kind:
--              {"monthly": [...], "quarterly": [...], "half-yearly": [...], "FY": [...], "AY": [...]}
--   p_stuck    "Stuck" cut-offs by status: {"in_progress": "2026-12-12T18:30:00Z", ...}
--              (the app works them out from STUCK_AFTER_DAYS, so the rule lives in one place)
create or replace function public.dashboard_data(p_today date, p_ct uuid, p_periods jsonb, p_stuck jsonb)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  v_me uuid := (select auth.uid());
  v_all boolean := public.has_perm('tasks_all');
  v_ct compliance_types;
  v_periods text[] := '{}';
begin
  select * into v_ct from compliance_types
   where not is_deleted and frequency <> 'one-time'
   order by (id = p_ct) desc nulls last, (code = 'GSTR3B') desc, category, code
   limit 1;
  if v_ct.id is not null then
    v_periods := array(select jsonb_array_elements_text(
      p_periods -> (case when v_ct.frequency = 'annual' then v_ct.annual_label else v_ct.frequency end)));
  end if;

  return jsonb_build_object(
    'summary', public.dashboard_summary(p_today),
    'ct', v_ct.id,
    'users', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'role', role, 'active', active) order by name)
        from users where not is_deleted), '[]'),
    'types', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', id, 'code', code, 'name', name, 'category', category, 'frequency', frequency,
               'default_due_rule', default_due_rule, 'default_checklist', default_checklist,
               'annual_label', annual_label, 'requires_ack', requires_ack, 'is_deleted', is_deleted)
             order by category, code)
        from compliance_types where not is_deleted), '[]'),
    'tags', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'tag', t.tag, 'clients', t.clients) order by lower(t.tag), t.tag)
        from public.client_tags() t), '[]'),
    -- Follow-ups due today or earlier (same rule as the task filter ?due=followup).
    'follow_ups', coalesce((
      select jsonb_agg(x order by x->>'next_follow_up_on', x->>'title') from (
        select jsonb_build_object('id', t.id, 'title', t.title, 'next_follow_up_on', t.next_follow_up_on,
                 'assigned_to', t.assigned_to, 'clients', case when c.id is null then null else jsonb_build_object('name', c.name) end) x
          from tasks t left join clients c on c.id = t.client_id
         where not t.is_deleted and t.status = 'waiting_on_client' and t.next_follow_up_on <= p_today
         order by t.next_follow_up_on, t.title
         limit 20) f), '[]'),
    -- Stuck work (same rule as ?due=stuck): first 8 and how many in all.
    'stuck', (
      with m as (
        select t.*, c.id c_id, c.name c_name from tasks t left join clients c on c.id = t.client_id
         where not t.is_deleted and t.status_changed_at < (p_stuck ->> t.status::text)::timestamptz)
      select jsonb_build_object(
        'count', (select count(*) from m),
        'rows', coalesce((select jsonb_agg(x order by o, i) from (
          select jsonb_build_object('id', id, 'title', title, 'status', status, 'status_changed_at', status_changed_at,
                   'assigned_to', assigned_to, 'reviewer_id', reviewer_id,
                   'clients', case when c_id is null then null else jsonb_build_object('name', c_name) end) x,
                 status_changed_at o, id i
            from m order by status_changed_at, id limit 8) s), '[]'))),
    -- Ready for review by me or with no reviewer (same rule as ?due=review).
    'review', (
      with m as (
        select t.*, c.id c_id, c.name c_name from tasks t left join clients c on c.id = t.client_id
         where not t.is_deleted and t.status = 'ready_for_review' and (t.reviewer_id = v_me or t.reviewer_id is null))
      select jsonb_build_object(
        'count', (select count(*) from m),
        'rows', coalesce((select jsonb_agg(x order by o, i) from (
          select jsonb_build_object('id', id, 'title', title, 'status', status, 'status_changed_at', status_changed_at,
                   'assigned_to', assigned_to, 'reviewer_id', reviewer_id,
                   'clients', case when c_id is null then null else jsonb_build_object('name', c_name) end) x,
                 status_changed_at o, id i
            from m order by status_changed_at, id limit 8) s), '[]'))),
    -- Team capacity: open tasks of everyone, only for those who see all tasks.
    'capacity', case when v_all then coalesce((
      select jsonb_agg(jsonb_build_object('assigned_to', assigned_to, 'status', status, 'due_date', due_date))
        from (select assigned_to, status, due_date from tasks
               where not is_deleted and status in ('not_started', 'waiting_on_client', 'in_progress', 'ready_for_review')
               limit 10000) o), '[]') end,
    -- Status grid: the chosen compliance's tasks for the year...
    'grid_tasks', case when v_ct.id is null then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id, 'client_id', t.client_id, 'period_label', t.period_label, 'status', t.status,
               'due_date', t.due_date, 'gstin', t.gstin,
               'clients', case when c.id is null then null else jsonb_build_object(
                 'name', c.name, 'client_code', c.client_code, 'gstins', c.gstins, 'gstin_info', c.gstin_info, 'tags', c.tags) end))
        from (select * from tasks
               where not is_deleted and compliance_type_id = v_ct.id and period_label = any (v_periods)
               limit 10000) t
        left join clients c on c.id = t.client_id), '[]') end,
    -- ...and the clients it is mapped to (only for those who see all tasks).
    'grid_mappings', case when v_ct.id is null or not v_all then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object(
               'client_id', m.client_id, 'gstins', m.gstins,
               'clients', case when c.id is null then null else jsonb_build_object(
                 'name', c.name, 'client_code', c.client_code, 'active', c.active, 'is_deleted', c.is_deleted,
                 'gstins', c.gstins, 'gstin_info', c.gstin_info, 'tags', c.tags) end))
        from (select * from client_compliances
               where compliance_type_id = v_ct.id and not is_deleted and active
               limit 5000) m
        left join clients c on c.id = m.client_id), '[]') end
  );
end $$;

revoke execute on function public.app_context() from public, anon;
revoke execute on function public.page_lists(boolean, boolean, boolean, boolean, boolean) from public, anon;
revoke execute on function public.dashboard_data(date, uuid, jsonb, jsonb) from public, anon;
grant execute on function public.app_context() to authenticated;
grant execute on function public.page_lists(boolean, boolean, boolean, boolean, boolean) to authenticated;
grant execute on function public.dashboard_data(date, uuid, jsonb, jsonb) to authenticated;
