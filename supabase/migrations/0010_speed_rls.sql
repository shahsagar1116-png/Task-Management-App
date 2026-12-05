-- =====================================================================
-- Task Management App · Speed: faster permission checks and lookups
-- Same rules as before, only faster:
-- * Every Row Level Security rule now works out "which firm / which role
--   is signed in" once per query, instead of once for every row it looks at
--   (Supabase advisor "auth_rls_initplan"). Matters as tasks grow to 5,000+.
-- * Indexes on the links the app looks up often (reviewer, default staff,
--   compliance mappings, due dates by compliance).
-- Safe to run more than once.
-- =====================================================================

-- ---------- Row Level Security rules (unchanged meaning) --------------------
alter policy client_compliances_insert on public.client_compliances
  with check (((firm_id = (select public.auth_firm_id())) AND (select public.is_partner_or_manager())));
alter policy client_compliances_select on public.client_compliances
  using ((firm_id = (select public.auth_firm_id())));
alter policy client_compliances_update on public.client_compliances
  using (((firm_id = (select public.auth_firm_id())) AND (select public.is_partner_or_manager())))
  with check ((firm_id = (select public.auth_firm_id())));
alter policy clients_insert on public.clients
  with check (((firm_id = (select public.auth_firm_id())) AND (select public.is_partner_or_manager())));
alter policy clients_select on public.clients
  using ((firm_id = (select public.auth_firm_id())));
alter policy clients_update on public.clients
  using (((firm_id = (select public.auth_firm_id())) AND (select public.is_partner_or_manager())))
  with check ((firm_id = (select public.auth_firm_id())));
alter policy compliance_types_insert on public.compliance_types
  with check (((firm_id = (select public.auth_firm_id())) AND (select public.is_partner_or_manager())));
alter policy compliance_types_select on public.compliance_types
  using ((firm_id = (select public.auth_firm_id())));
alter policy compliance_types_update on public.compliance_types
  using (((firm_id = (select public.auth_firm_id())) AND (select public.is_partner_or_manager())))
  with check ((firm_id = (select public.auth_firm_id())));
alter policy due_date_changes_select on public.due_date_changes
  using (((firm_id = (select public.auth_firm_id())) AND (select public.is_partner_or_manager())));
alter policy due_dates_insert on public.due_dates
  with check (((firm_id = (select public.auth_firm_id())) AND (select public.is_partner_or_manager())));
alter policy due_dates_select on public.due_dates
  using ((firm_id = (select public.auth_firm_id())));
alter policy due_dates_update on public.due_dates
  using (((firm_id = (select public.auth_firm_id())) AND (select public.is_partner_or_manager())))
  with check ((firm_id = (select public.auth_firm_id())));
alter policy firms_select on public.firms
  using ((id = (select public.auth_firm_id())));
alter policy firms_update on public.firms
  using (((id = (select public.auth_firm_id())) AND (select public.is_partner())))
  with check ((id = (select public.auth_firm_id())));
alter policy follow_ups_insert on public.follow_ups
  with check (((firm_id = (select public.auth_firm_id())) AND (sent_by = (select auth.uid())) AND ((select public.is_partner_or_manager()) OR ((task_id IS NOT NULL) AND public.can_see_task(task_id)))));
alter policy follow_ups_select on public.follow_ups
  using (((firm_id = (select public.auth_firm_id())) AND ((select public.is_partner_or_manager()) OR ((task_id IS NOT NULL) AND public.can_see_task(task_id)))));
alter policy follow_ups_update on public.follow_ups
  using (((firm_id = (select public.auth_firm_id())) AND ((select public.is_partner_or_manager()) OR (sent_by = (select auth.uid())))))
  with check ((firm_id = (select public.auth_firm_id())));
alter policy message_templates_insert on public.message_templates
  with check (((firm_id = (select public.auth_firm_id())) AND (select public.is_partner_or_manager())));
alter policy message_templates_select on public.message_templates
  using ((firm_id = (select public.auth_firm_id())));
alter policy message_templates_update on public.message_templates
  using (((firm_id = (select public.auth_firm_id())) AND (select public.is_partner_or_manager())))
  with check ((firm_id = (select public.auth_firm_id())));
alter policy task_activity_insert on public.task_activity
  with check (((firm_id = (select public.auth_firm_id())) AND (action = 'comment'::text) AND (user_id = (select auth.uid())) AND public.can_see_task(task_id)));
alter policy task_activity_select on public.task_activity
  using (((firm_id = (select public.auth_firm_id())) AND public.can_see_task(task_id)));
alter policy task_documents_insert on public.task_documents
  with check (((firm_id = (select public.auth_firm_id())) AND public.can_see_task(task_id)));
alter policy task_documents_select on public.task_documents
  using (((firm_id = (select public.auth_firm_id())) AND public.can_see_task(task_id)));
alter policy task_documents_update on public.task_documents
  using (((firm_id = (select public.auth_firm_id())) AND public.can_see_task(task_id)))
  with check (((firm_id = (select public.auth_firm_id())) AND public.can_see_task(task_id)));
alter policy task_generation_runs_select on public.task_generation_runs
  using (((firm_id = (select public.auth_firm_id())) AND (select public.is_partner_or_manager())));
alter policy tasks_insert on public.tasks
  with check (((firm_id = (select public.auth_firm_id())) AND ((select public.is_partner_or_manager()) OR (assigned_to = (select auth.uid())))));
alter policy tasks_select on public.tasks
  using (((firm_id = (select public.auth_firm_id())) AND ((select public.is_partner_or_manager()) OR (assigned_to = (select auth.uid())))));
alter policy tasks_update on public.tasks
  using (((firm_id = (select public.auth_firm_id())) AND ((select public.is_partner_or_manager()) OR (assigned_to = (select auth.uid())))))
  with check (((firm_id = (select public.auth_firm_id())) AND ((select public.is_partner_or_manager()) OR (assigned_to = (select auth.uid())))));
alter policy users_insert on public.users
  with check (((firm_id = (select public.auth_firm_id())) AND (select public.is_partner())));
alter policy users_select on public.users
  using ((firm_id = (select public.auth_firm_id())));
alter policy users_update on public.users
  using (((firm_id = (select public.auth_firm_id())) AND (select public.is_partner())))
  with check ((firm_id = (select public.auth_firm_id())));


-- ---------- Indexes ----------------------------------------------------------
create index if not exists tasks_reviewer_idx on public.tasks (reviewer_id);
create index if not exists clients_default_staff_idx on public.clients (default_staff_id);
create index if not exists client_compliances_type_idx on public.client_compliances (compliance_type_id);
create index if not exists client_compliances_assigned_idx on public.client_compliances (assigned_to);
create index if not exists due_dates_type_period_idx on public.due_dates (compliance_type_id, period_label);
create index if not exists follow_ups_sent_by_idx on public.follow_ups (sent_by);
create index if not exists task_activity_user_idx on public.task_activity (user_id);
