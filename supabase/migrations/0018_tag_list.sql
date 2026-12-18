-- =====================================================================
-- Task Management App · Tag list in Settings
--   * client_tag_list: the firm's tags, added, renamed and removed on the
--     Settings > Client tags page; the client form picks from this list
--   * tags already on clients are copied into the list
--   * a tag saved on a client that is not in the list yet (Excel import)
--     is added to the list by itself
--   * rename_client_tag() / remove_client_tag() change every client too
-- Run once in Supabase: SQL Editor > New query > paste > Run.
-- Safe to run more than once.
-- =====================================================================

create table if not exists public.client_tag_list (
  id          uuid primary key default gen_random_uuid(),
  firm_id     uuid not null references public.firms (id),
  name        text not null check (btrim(name) <> '' and length(name) <= 30),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  is_deleted  boolean not null default false
);
create unique index if not exists client_tag_list_firm_name_uniq
  on public.client_tag_list (firm_id, lower(name)) where not is_deleted;

drop trigger if exists client_tag_list_touch on public.client_tag_list;
create trigger client_tag_list_touch before update on public.client_tag_list
  for each row execute function public.touch_updated_at();
drop trigger if exists client_tag_list_firm on public.client_tag_list;
create trigger client_tag_list_firm before insert on public.client_tag_list
  for each row execute function public.set_firm_id();

alter table public.client_tag_list enable row level security;
drop policy if exists client_tag_list_select on public.client_tag_list;
create policy client_tag_list_select on public.client_tag_list for select to authenticated
  using (firm_id = (select public.auth_firm_id()));
drop policy if exists client_tag_list_insert on public.client_tag_list;
create policy client_tag_list_insert on public.client_tag_list for insert to authenticated
  with check (firm_id = (select public.auth_firm_id()) and (select public.has_perm('clients_edit')));
drop policy if exists client_tag_list_update on public.client_tag_list;
create policy client_tag_list_update on public.client_tag_list for update to authenticated
  using (firm_id = (select public.auth_firm_id()) and (select public.has_perm('clients_edit')))
  with check (firm_id = (select public.auth_firm_id()));
grant select, insert, update on public.client_tag_list to authenticated;

-- Tags already on clients join the list (first spelling wins).
insert into public.client_tag_list (firm_id, name)
select distinct on (c.firm_id, lower(t)) c.firm_id, t
  from public.clients c, unnest(c.tags) t
 where not c.is_deleted
   and not exists (select 1 from public.client_tag_list l
                    where l.firm_id = c.firm_id and not l.is_deleted and lower(l.name) = lower(t))
 order by c.firm_id, lower(t), t;

-- A tag saved on a client that the list does not have yet is added to it.
create or replace function public.clients_add_new_tags()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into client_tag_list (firm_id, name)
  select distinct on (lower(t)) new.firm_id, t
    from unnest(new.tags) t
   where not exists (select 1 from client_tag_list l
                      where l.firm_id = new.firm_id and not l.is_deleted and lower(l.name) = lower(t))
   order by lower(t), t
  on conflict (firm_id, lower(name)) where not is_deleted do nothing;
  return null;
end $$;
drop trigger if exists clients_add_new_tags on public.clients;
create trigger clients_add_new_tags after insert or update of tags on public.clients
  for each row when (cardinality(new.tags) > 0)
  execute function public.clients_add_new_tags();

-- The firm's tags from the list, A to Z, with how many clients carry each
-- (archived clients not counted). Row Level Security keeps it to the firm.
drop function if exists public.client_tags();
create function public.client_tags()
returns table (id uuid, tag text, clients integer)
language sql stable set search_path = public as $$
  select l.id, l.name,
         (select count(*) from clients c
           where c.firm_id = l.firm_id and not c.is_deleted and l.name = any(c.tags))::integer
    from client_tag_list l
   where not l.is_deleted
   order by lower(l.name), l.name
$$;

-- Rename a tag in the list and on every client. Returns how many clients changed.
create or replace function public.rename_client_tag(p_id uuid, p_name text)
returns integer language plpgsql set search_path = public as $$
declare
  v_old text;
  v_new text := btrim(regexp_replace(translate(coalesce(p_name, ''), ',;{}"\', '      '), '\s+', ' ', 'g'));
  n integer;
begin
  if v_new = '' then raise exception 'Type the tag name.'; end if;
  if length(v_new) > 30 then raise exception 'A tag can be at most 30 characters.'; end if;
  select name into v_old from client_tag_list where id = p_id and not is_deleted;
  if v_old is null then raise exception 'This tag could not be found.'; end if;
  update client_tag_list set name = v_new where id = p_id;
  if not found then raise exception 'Your role is not allowed to change tags.'; end if;
  update clients c
     set tags = array(select case when lower(t) = lower(v_old) then v_new else t end from unnest(c.tags) t)
   where c.firm_id = (select firm_id from client_tag_list where id = p_id)
     and exists (select 1 from unnest(c.tags) t where lower(t) = lower(v_old));
  get diagnostics n = row_count;
  return n;
end $$;

-- Remove a tag from the list and from every client. Returns how many clients changed.
create or replace function public.remove_client_tag(p_id uuid)
returns integer language plpgsql set search_path = public as $$
declare
  v_name text;
  v_firm uuid;
  n integer;
begin
  select name, firm_id into v_name, v_firm from client_tag_list where id = p_id and not is_deleted;
  if v_name is null then raise exception 'This tag could not be found.'; end if;
  update client_tag_list set is_deleted = true where id = p_id;
  if not found then raise exception 'Your role is not allowed to change tags.'; end if;
  update clients c
     set tags = array(select t from unnest(c.tags) t where lower(t) <> lower(v_name))
   where c.firm_id = v_firm
     and exists (select 1 from unnest(c.tags) t where lower(t) = lower(v_name));
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------- Grants ---------------------------------------------------------------------

revoke execute on function public.client_tags() from public, anon;
revoke execute on function public.rename_client_tag(uuid, text) from public, anon;
revoke execute on function public.remove_client_tag(uuid) from public, anon;
revoke execute on function public.clients_add_new_tags() from public, anon, authenticated;
grant execute on function public.client_tags() to authenticated;
grant execute on function public.rename_client_tag(uuid, text) to authenticated;
grant execute on function public.remove_client_tag(uuid) to authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select, insert, update on public.client_tag_list to service_role;
    grant execute on all functions in schema public to service_role;
  end if;
end $$;
