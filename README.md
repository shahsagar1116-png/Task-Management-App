# Task Management App

Compliance task tracker for Sagar B Shah & Associates. Built with Next.js, Supabase (Mumbai region) and Vercel. The full requirements are in [CLAUDE.md](CLAUDE.md).

**Status:** Phase 5 of 8 (recurring task engine).

## Set up (one time)

You need your Supabase and Vercel accounts. Do not paste any key into chat or into the code; keys go only into Vercel's settings.

### 1. Create the Supabase project

1. Go to [supabase.com/dashboard](https://supabase.com/dashboard) and click **New project**.
2. Name: `task-management-app`. Database password: click **Generate a password** and save it in your password manager.
3. Region: **South Asia (Mumbai)**. Click **Create new project** and wait about two minutes.

### 2. Create the database tables

1. In the project, open **SQL Editor** (left menu) and click **New query**.
2. Open [`supabase/migrations/0001_phase1_schema.sql`](supabase/migrations/0001_phase1_schema.sql) on GitHub, click the **Copy raw file** button, and paste it into the query box.
3. Click **Run**. You should see "Success. No rows returned".
4. Click **+** for another new query, and do the same with [`supabase/migrations/0002_api_grants.sql`](supabase/migrations/0002_api_grants.sql). It lets the app read the tables.
5. Do the same again with [`supabase/migrations/0003_phase2_clients.sql`](supabase/migrations/0003_phase2_clients.sql). It adds PAN/GSTIN checks and client search.
6. Do the same again with [`supabase/migrations/0004_client_code_format.sql`](supabase/migrations/0004_client_code_format.sql). It lets the partner choose the client code format (e.g. SBS001) under **Firm settings**.
7. Do the same again with [`supabase/migrations/0005_phase3_compliance.sql`](supabase/migrations/0005_phase3_compliance.sql). It adds the standard compliance types and the due-date calendar.
8. Run any later file in `supabase/migrations/` the same way, in number order.

### 3. Create your own partner login

1. Open **Authentication > Users**, click **Add user > Create new user**.
2. Enter your email and a strong password, keep **Auto Confirm User** ticked, and click **Create user**.
3. Back in **SQL Editor > New query**, paste this line with your own email and name, then click **Run**:

   ```sql
   select public.bootstrap_partner('your@email.com', 'Sagar Shah', 'Sagar B Shah & Associates');
   ```

   It should answer "your@email.com is now partner of Sagar B Shah & Associates".

### 4. Turn off public sign-up

1. Open **Authentication > Sign In / Providers**.
2. Turn **off** "Allow new users to sign up" and click **Save**. Only a partner adds users, from inside the app.

### 5. Put the app on Vercel

1. Go to [vercel.com/new](https://vercel.com/new) and import the `Task-Management-App` GitHub repository (allow Vercel to see it if asked).
2. Before clicking Deploy, open **Environment Variables** and add these three. Copy each value from Supabase **Project Settings** (gear icon):

   | Name | Where to copy it from |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | **Data API** > Project URL |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | **API Keys** > Publishable key |
   | `SUPABASE_SECRET_KEY` | **API Keys** > Secret keys > reveal and copy |

   (If your project shows "anon" and "service_role" keys instead, use anon for the publishable one and service_role for the secret one.)
3. Click **Deploy**. When it finishes, copy the app's address, for example `https://task-management-app.vercel.app`.

### 6. Tell Supabase the app's address (for password-reset emails)

1. In Supabase open **Authentication > URL Configuration**.
2. Site URL: paste the Vercel address from step 5.
3. Under Redirect URLs click **Add URL** and add the same address followed by `/**`, for example `https://task-management-app.vercel.app/**`. Click **Save**.

## Phase 1 test

1. Open the Vercel address. You land on the sign-in page. Sign in with your partner login.
2. You see the dashboard with "Partner" next to your name, and a **Users** link at the top.
3. Open **Users** and add a staff user: name, email, role **Staff**, and a temporary password.
4. Sign out. Sign in as the staff user. There is no Users link.
5. As staff, type `/settings/users` at the end of the address. You see **Not allowed**. (This is the Phase 1 acceptance test.)
6. Optional: click **Forgot password?** on the sign-in page and check that the reset email arrives and lets you set a new password. Supabase's built-in email sends only a few emails per hour; the firm's own email is set up in a later phase.
7. Optional: as partner, deactivate the staff user, then try signing in as them. It should fail.

## Phase 2 test (clients)

1. Sign in as partner and open **Clients**. Click **Import from Excel**, then **Download template**.
2. Copy your client list into the template (one client per row; only the name is required) and save it.
3. Back on the import page, choose the file and click **Check file**. Nothing is saved yet. Rows with a wrong PAN or GSTIN are shown in red with the reason.
4. Click **Import N clients**. Rows with errors are left out; fix them in Excel and check the file again (clients already imported are skipped).
5. On **Clients**, try the search (name, code, PAN or part of a GSTIN) and the filters. Click **Export to Excel**.
6. Open a client: check the tabs, click **Edit**, change something and save.
7. Sign in as staff: Clients shows the list, but no Add, Import, Export or Edit buttons, and `/clients/new` shows **Not allowed**.

## Phase 3 test (compliances and due dates)

1. Run [`supabase/migrations/0005_phase3_compliance.sql`](supabase/migrations/0005_phase3_compliance.sql) once in the SQL Editor (same way as above). It adds the 17 standard compliance types.
2. Sign in as partner. Open **Due dates** and click **Fill calendar**. Every due date for last, this and next financial year is added from the default rules.
3. Open **Compliances**. Check the list and the "Default due date" column. Click a name to change its rule or document checklist. **Add compliance type** adds a new one.
4. Click **Map to many clients**. Choose **GSTR-3B (monthly)**, click **Show clients**, tick 20 clients (or the box at the top to tick all), and click **Apply to 20 clients**. (This is the first half of the Phase 3 acceptance test.)
5. Open one of those clients, **Compliances** tab: GSTR-3B is ticked. Tick another compliance, choose the staff and start period, and click **Save compliances**.
6. Open **Due dates**, choose Compliance **GSTR-3B (monthly)**, and click **Edit** on a month. Enter an **Extended due date** and a note such as the CBIC notification number, and click **Save**. The calendar shows the new date and the change history shows who changed it and when. (Second half of the acceptance test.) Once tasks exist (Phase 4 and 5), the message also says how many open tasks moved.
7. Sign in as staff: there are no Compliances or Due dates links, and typing `/due-dates` shows **Not allowed**.

## Phase 5 test (recurring tasks)

1. Run [`supabase/migrations/0007_phase5_recurring.sql`](supabase/migrations/0007_phase5_recurring.sql) once in the SQL Editor.
2. In Vercel: **Settings > Environment Variables**, add `CRON_SECRET` with any long random text (for example 40 letters and numbers typed at random), for all environments, then redeploy. Vercel sends it when it starts the daily job, so nobody else can.
3. Sign in as partner, open **Tasks** and click **Generate tasks**. The page lists every task due in the next 30 days that does not exist yet (client, task, assignee, due date). Nothing is saved yet.
4. Click **Create N tasks**. Open one task: title like "GSTR-3B – Nov-2026", assignee from the mapping, due date from the calendar, the document checklist filled in.
5. Click **Generate tasks** again: "No new tasks to create". (Running it twice creates no duplicates.)
6. Open **Due dates**, give one of those periods an **Extended due date** and save. The message says how many open tasks moved; the tasks now show the new date.
7. Next morning, open **Generate tasks**: under **Recent runs** you see "Daily 7 AM job". (Vercel's free plan starts it some time between about 6:30 and 7:30 AM.)

## For developers

```bash
cp .env.example .env.local   # fill in the values
npm install
npm run dev                  # http://localhost:3000
npm run lint && npm run typecheck && npm run test:unit && npm run test:db && npm run build
```

- `supabase/migrations/`: database schema and Row Level Security. Run new files in order in the SQL Editor.
- `supabase/tests/rls.test.mjs`: checks the security rules on an in-memory Postgres.
- `src/app/(auth)`: sign-in, forgot and reset password. `src/app/(app)`: signed-in pages.
- `src/lib/session.ts`: the signed-in user and role.
- `src/lib/clients.ts`: client fields and PAN/GSTIN/mobile checks, shared by the form and the Excel import (tests in `tests/clients.test.mjs`, `npm run test:unit`).
- `src/lib/compliance.ts`: period labels (Nov-2026, Q3 FY 2026-27, AY 2027-28) and due-date rules ("M+1:20" = 20th of the month after the period ends), tests in `tests/compliance.test.mjs`. `src/lib/compliance-db.ts` fills the calendar from the rules and calls the recurring task engine (`generate_recurring_tasks` in `0007_phase5_recurring.sql`). `src/app/api/cron/daily` is the daily job (Vercel Cron, `vercel.json`, needs `CRON_SECRET`).
- `src/lib/excel.ts`: reading and writing client Excel files (exceljs).
