-- =====================================================================
-- Task Management App · Client tags
--   * clients.tags: short labels such as "ITR only" or "Family returns",
--     several per client, used to filter clients, tasks, bulk mapping and
--     the dashboard grid
--   * client_tags(): the firm's tags with how many clients carry each
--   * set_client_tag(): add or remove one tag on many clients at once
-- Run once in Supabase: SQL Editor > New query > paste > Run.
-- Safe to run more than once.
-- =====================================================================

alter table public.clients add column if not exists tags text[] not null default '{}';
create index if not exists clients_tags_idx on public.clients using gin (tags);

-- Keep tags tidy: no commas, braces or quotes, single spaces, at most 30
-- characters, no blank or repeated tags (ignoring capitals), at most 10.
-- Named so it runs before clients_search_text (triggers run in name order).
create or replace function public.clients_clean_tags()
returns trigger language plpgsql set search_path = public as $$
declare
  v text;
  tidy text[] := '{}';
begin
  if tg_op = 'UPDATE' and new.tags is not distinct from old.tags then
    return new;
  end if;
  foreach v in array coalesce(new.tags, '{}') loop
    v := left(btrim(regexp_replace(translate(coalesce(v, ''), ',;{}"\', '      '), '\s+', ' ', 'g')), 30);
    v := btrim(v);
    continue when v = '';
    continue when exists (select 1 from unnest(tidy) o where lower(o) = lower(v));
    tidy := tidy || v;
  end loop;
  if cardinality(tidy) > 10 then
    raise exception 'A client can have at most 10 tags.' using errcode = 'check_violation';
  end if;
  new.tags := tidy;
  return new;
end $$;
drop trigger if exists clients_clean_tags on public.clients;
create trigger clients_clean_tags before insert or update on public.clients
  for each row execute function public.clients_clean_tags();

-- Search on the client list also finds tags.
create or replace function public.clients_set_search_text()
returns trigger language plpgsql as $$
begin
  new.search_text := lower(concat_ws(' ', new.name, new.client_code, new.pan,
                                     array_to_string(new.gstins, ' '), new.group_name,
                                     array_to_string(new.tags, ' ')));
  return new;
end $$;

-- The firm's tags (Row Level Security keeps it to the user's firm), A to Z,
-- with the number of clients (archived ones not counted).
create or replace function public.client_tags()
returns table (tag text, clients integer)
language sql stable set search_path = public as $$
  select t, count(*)::integer
    from clients c, unnest(c.tags) t
   where not c.is_deleted
   group by t
   order by lower(t), t
$$;

-- Add (p_add true) or remove one tag on many clients. Runs as the user, so
-- only someone allowed to edit clients changes anything. Returns how many
-- clients changed.
create or replace function public.set_client_tag(p_clients uuid[], p_tag text, p_add boolean)
returns integer
language plpgsql set search_path = public as $$
declare
  v_tag text := btrim(regexp_replace(coalesce(p_tag, ''), '\s+', ' ', 'g'));
  n integer;
begin
  if v_tag = '' then
    raise exception 'Type a tag first.';
  end if;
  if p_add then
    update clients c
       set tags = c.tags || v_tag
     where c.id = any(p_clients)
       and not c.is_deleted
       and not exists (select 1 from unnest(c.tags) t where lower(t) = lower(v_tag));
  else
    update clients c
       set tags = array(select t from unnest(c.tags) t where lower(t) <> lower(v_tag))
     where c.id = any(p_clients)
       and exists (select 1 from unnest(c.tags) t where lower(t) = lower(v_tag));
  end if;
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------- Grants ---------------------------------------------------------------------

revoke execute on function public.client_tags() from public, anon;
revoke execute on function public.set_client_tag(uuid[], text, boolean) from public, anon;
grant execute on function public.client_tags() to authenticated;
grant execute on function public.set_client_tag(uuid[], text, boolean) to authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on all functions in schema public to service_role;
  end if;
end $$;
