-- Keep the app awake during office hours.
--
-- Vercel puts the app's server to sleep after a few minutes with no visitors.
-- The first click after that has to wake it up, which takes a few seconds and
-- looks like the click did not work. This asks the database to open the login
-- page every 4 minutes from 7:30 AM to 9:30 PM IST (02:00-15:59 UTC), so the
-- server stays awake while people are working. It costs nothing: about 3,200
-- tiny requests a month, far below Vercel's free limit.
--
-- If the app's web address ever changes, run this file again with the new one.
-- To stop it: select cron.unschedule('keep-app-warm');
--
-- Needs the pg_cron and pg_net extensions, which every Supabase project has.
-- The test database has neither, so there the file does nothing.

do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron')
     or not exists (select 1 from pg_available_extensions where name = 'pg_net') then
    raise notice 'pg_cron / pg_net not available: keep-warm job not created';
    return;
  end if;

  create extension if not exists pg_cron;
  create extension if not exists pg_net;

  -- cron.schedule with the same name replaces the earlier job.
  perform cron.schedule(
    'keep-app-warm',
    '*/4 2-15 * * *',
    $job$select net.http_get('https://task-management-app-black-zeta.vercel.app/login', timeout_milliseconds := 10000)$job$
  );
end
$$;
