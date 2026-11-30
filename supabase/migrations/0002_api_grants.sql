-- =====================================================================
-- Task Management App · Give the app's signed-in users table access
-- Newer Supabase projects do not grant the "authenticated" role access to
-- new tables and functions automatically. Without these grants every
-- query from the app is refused and users see "Your login is not active".
-- Row Level Security (0001) still decides which rows each user can see.
-- Safe to run more than once.
-- =====================================================================

grant usage on schema public to anon, authenticated;
grant select, insert, update on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

-- Keep the first-partner helper owner-only.
revoke execute on function public.bootstrap_partner(text, text, text) from public, anon, authenticated;
