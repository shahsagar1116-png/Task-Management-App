# Task Management App — Requirements

## 1. Purpose and scope

An internal web app for Sagar B Shah & Associates that auto-creates statutory compliance tasks for each client, tracks them to filing, and chases clients for pending data. Version 1 is for our office only; the design keeps a path open to serve other firms later.

| Item | In scope for v1 | Out of scope for v1 |
| --- | --- | --- |
| Clients | Client master, Excel import, compliance mapping | Client login or portal |
| Tasks | Manual and recurring tasks, assignment, status, comments | Timesheets, billing, invoicing |
| Follow-ups | Document checklists, WhatsApp click-to-chat, email reminders, follow-up log | WhatsApp Business API, bulk campaigns |
| Reporting | Partner dashboard, staff-wise view, daily summary email | Profitability and billing reports |
| Users | Partner, manager, staff roles | Multiple firms, subscriptions |
| Other | Editable due-date calendar | DSC register, document storage, mobile app |

## 2. Users and roles

Three roles control what each person sees and changes. Only the partner creates user accounts; there is no public signup.

| Action | Partner | Manager | Staff |
| --- | --- | --- | --- |
| Add or remove users | Yes | No | No |
| Add, edit, import clients | Yes | Yes | No |
| Edit compliance mapping and due-date calendar | Yes | Yes | No |
| See tasks | All | All | Own tasks only |
| Create and assign tasks | Yes | Yes | Own tasks only |
| Change task status | Yes | Yes | Own tasks, up to "Ready for review" |
| Mark task "Filed / Completed" | Yes | Yes | No |
| Send follow-ups and log them | Yes | Yes | Yes, for own tasks |
| Delete clients or tasks | Yes (soft delete) | No | No |
| See dashboard | Full firm | Full firm | Own workload |

## 3. Tech stack and project rules

The app uses a standard, well-documented stack so Claude Code can build and maintain it reliably.

| Layer | Choice | Notes |
| --- | --- | --- |
| Framework | Next.js (App Router) with TypeScript | One codebase for screens and server logic |
| UI | Tailwind CSS + shadcn/ui | Clean tables and forms; desktop-first, usable on mobile |
| Database, login, roles | Supabase (Postgres, Auth, Row Level Security) | Mumbai (ap-south-1) region |
| Scheduled jobs | Vercel Cron or Supabase pg_cron | Daily at 7:00 AM IST |
| Email | Firm Outlook account via SMTP, or Resend | Sender: firm email address |
| WhatsApp | wa.me click-to-chat links with pre-filled text | No API, no cost |
| Hosting | Vercel | Free tier to start |
| Code storage | Private GitHub repository | Commit after each working feature |

**Rules Claude Code must follow**

- Every table has a `firm_id` column, and Row Level Security filters by it, so more firms can be added later.
- Use Supabase Row Level Security for role permissions; never rely only on hiding buttons.
- All dates are stored as dates and shown as DD-MM-YYYY in Indian Standard Time.
- Amounts, if any, are shown in Indian format (1,00,000).
- Never hard-delete clients or tasks; use an `is_deleted` flag.
- Keep an audit log of status changes (who, when, from, to).
- No secrets in code; use environment variables.
- Build one phase at a time (Section 8) and stop for testing after each.
- The owner is not a programmer: explain every step he must do himself (creating accounts, copying keys) in plain, numbered steps.

## 4. Data model

Ten tables hold everything. Every table also has `id`, `firm_id`, `created_at`, `updated_at` and `is_deleted`.

| Table | Key fields | Links to |
| --- | --- | --- |
| firms | name, address, email, phone | — |
| users | name, email, mobile, role (partner / manager / staff), active | firms |
| clients | name, client_code, type (individual / HUF / firm / LLP / company / trust / AOP), PAN, GSTIN(s), TAN, CIN/LLPIN, contact_person, mobile, whatsapp_number, email, group_name, default_staff_id, remarks, active | users |
| compliance_types | code (e.g. GSTR3B), name, category (GST / TDS / Income Tax / ROC / Audit / Other), frequency (monthly / quarterly / half-yearly / annual / one-time), default_due_rule, default_checklist | — |
| client_compliances | client_id, compliance_type_id, assigned_to, start_period, end_period, active | clients, compliance_types, users |
| due_dates | compliance_type_id, period_label (e.g. Nov-2026, Q3 FY 2026-27, AY 2027-28), period_start, period_end, due_date, extended_due_date, notes | compliance_types |
| tasks | client_id, compliance_type_id (blank for ad-hoc), period_label, title, assigned_to, reviewer_id, status, priority (low / normal / high), due_date, completed_on, acknowledgement_no, remarks, source (recurring / manual) | clients, compliance_types, users |
| task_documents | task_id, document_name, received (yes/no), received_on | tasks |
| follow_ups | task_id, client_id, channel (WhatsApp / email / call), message, sent_by, sent_on, client_response, next_follow_up_on | tasks, clients, users |
| task_activity | task_id, user_id, action (created / status change / comment / reassigned / due date change), old_value, new_value, comment, at | tasks, users |

**Uniqueness rule:** one task per client + compliance type + period_label. The recurring engine must never create duplicates.

## 5. Compliance master and due-date calendar

The app ships with the compliance list below as seed data. Due dates are defaults only: partners and managers edit them in the app (Section 6.8), and any government extension is entered in `extended_due_date`, which then overrides the original for every open task.

| Code | Compliance | Category | Frequency | Default due date (verify before go-live) |
| --- | --- | --- | --- | --- |
| GSTR1 | GSTR-1 (monthly) | GST | Monthly | 11th of next month |
| GSTR1Q | GSTR-1 / IFF (QRMP) | GST | Quarterly | 13th after quarter end |
| GSTR3B | GSTR-3B (monthly) | GST | Monthly | 20th of next month |
| GSTR3BQ | GSTR-3B (QRMP, Gujarat) | GST | Quarterly | 22nd after quarter end |
| PMT06 | GST PMT-06 payment (QRMP) | GST | Monthly (first two months of quarter) | 25th of next month |
| GSTR9 | GSTR-9 / 9C annual return | GST | Annual | 31 December after FY end |
| CMP08 | CMP-08 (composition) | GST | Quarterly | 18th after quarter end |
| GSTR4 | GSTR-4 annual return (composition) | GST | Annual | 30 June after FY end |
| TDSPAY | TDS / TCS payment | TDS | Monthly | 7th of next month (30 April for March) |
| TDSRET | TDS return 24Q / 26Q / 27Q | TDS | Quarterly | 31 Jul, 31 Oct, 31 Jan, 31 May |
| TCSRET | TCS return 27EQ | TDS | Quarterly | 31 Jul, 31 Oct, 31 Jan, 31 May (from tax year 2026-27) |
| ADVTAX | Advance tax instalment | Income Tax | Quarterly | 15 Jun, 15 Sep, 15 Dec, 15 Mar |
| ITR | Income tax return (non-audit) | Income Tax | Annual | 31 July |
| TAR | Tax audit report | Audit | Annual | 30 September |
| ITRA | Income tax return (audit cases) | Income Tax | Annual | 31 October |
| AOC4 | AOC-4 financial statements | ROC | Annual | 30 days from AGM |
| MGT7 | MGT-7 / 7A annual return | ROC | Annual | 60 days from AGM |
| PFESI | PF / ESI payment | Payroll | Monthly | 15th of next month |
| ADHOC | Any other work (notices, certificates, registrations) | Other | One-time | Set manually |

**Period labels** follow one format so the app can match tasks: `Nov-2026` for months, `Q3 FY 2026-27` for quarters, `FY 2026-27` or `AY 2027-28` for annual items.

**Default document checklists** (editable per compliance type), for example GSTR-3B: sales register, purchase register, GSTR-2B reconciliation confirmation, bank statement. Each new task copies its checklist into `task_documents`.

## 6. Functional requirements

Eight modules, each with the screens and behaviour below.

### 6.1 Client master

| Ref | Requirement |
| --- | --- |
| C1 | Client list with search (name, code, PAN, GSTIN) and filters (type, group, assigned staff, active) |
| C2 | Add / edit client form; PAN and GSTIN format validation |
| C3 | Import clients from Excel using a downloadable template; show errors row by row before saving |
| C4 | Client detail page with tabs: profile, compliances, open tasks, completed tasks, follow-up history |
| C5 | Export client list to Excel |

### 6.2 Compliance mapping

| Ref | Requirement |
| --- | --- |
| M1 | On the client page, tick applicable compliances and set assigned staff for each |
| M2 | Bulk mapping: select many clients and apply a compliance in one step |
| M3 | Set start period (and optional end period) so tasks begin and stop at the right time |

### 6.3 Tasks

| Ref | Requirement |
| --- | --- |
| T1 | Task list with filters: status, staff, client, compliance, period, due this week, overdue |
| T2 | Views: list view and a board view grouped by status |
| T3 | Create ad-hoc task: client, title, assignee, reviewer, due date, priority |
| T4 | Task detail: document checklist, comments, activity history, follow-up log, acknowledgement number |
| T5 | Bulk actions: reassign, change status, change due date |
| T6 | Overdue tasks shown in red; due in 3 days in amber |
| T7 | Export task list to Excel |

### 6.4 Recurring task engine

| Ref | Requirement |
| --- | --- |
| R1 | Runs daily at 7:00 AM IST and on demand via a "Generate tasks" button (partner / manager) |
| R2 | For each active client compliance, create a task for every period whose due date falls within the next 30 days, if not already created |
| R3 | Task gets title (e.g. "GSTR-3B – Nov-2026"), assignee from mapping, due date from calendar, and the document checklist |
| R4 | If a due date is extended, update open tasks of that compliance and period |
| R5 | Show a preview of tasks to be created when run manually |

### 6.5 Client follow-up

| Ref | Requirement |
| --- | --- |
| F1 | On a task, "Request documents" builds a message listing pending checklist items |
| F2 | WhatsApp button opens wa.me with the client's number and the message pre-filled; the app logs it as sent when clicked |
| F3 | Email button sends the same message from the firm email and logs it |
| F4 | Editable message templates in English and Gujarati, with fields like {client_name}, {period}, {documents}, {due_date} |
| F5 | Setting the status to "Waiting on client" asks for the next follow-up date |
| F6 | "Follow-ups due today" list on the dashboard |
| F7 | Optional automatic email reminder every N days (default 3) while status is "Waiting on client" |
| F8 | Client-wise follow-up history |

### 6.6 Dashboard

| Ref | Requirement |
| --- | --- |
| D1 | Counts: overdue, due this week, waiting on client, ready for review, completed this month |
| D2 | Compliance-wise status grid: clients as rows, months as columns, cell colour by status (e.g. GSTR-3B for the year) |
| D3 | Staff-wise workload: open tasks and overdue tasks per person |
| D4 | Follow-ups due today |
| D5 | Click any count to open the filtered task list |

### 6.7 Notifications

| Ref | Requirement |
| --- | --- |
| N1 | Daily 8:00 AM email to each staff member: their tasks due in 7 days and overdue |
| N2 | Daily 8:00 AM email to partner: firm summary (counts from D1 plus overdue list) |
| N3 | In-app notice when a task is assigned to you or sent back from review |

### 6.8 Settings: due-date calendar

| Ref | Requirement |
| --- | --- |
| S1 | Due-date calendar screen (partner / manager): list by compliance and period, with filters |
| S2 | Edit any due date, or enter an extended due date with a note (e.g. CBDT / CBIC notification reference) |
| S3 | Saving an extension updates all open tasks of that compliance and period, and shows how many tasks changed |
| S4 | Set the default rule per compliance type (e.g. "20th of next month") so the app fills next year's calendar automatically |
| S5 | Add new compliance types and checklists without code changes |
| S6 | Every change is logged: who, when, old date, new date |

## 7. Task statuses and workflow rules

Every task moves through five statuses, plus "Not applicable" for periods where no work is needed. Staff move work forward; only a partner or manager closes it.

Allowed status changes:

- Not started → In progress
- Not started → Waiting on client
- In progress → Waiting on client (documents pending)
- Waiting on client → In progress (data received)
- In progress → Ready for review
- Ready for review → In progress (sent back for correction)
- Ready for review → Filed / Completed (partner or manager only)
- Any open status → Not applicable (partner or manager only)

| Status | Meaning | Who sets it | Rule |
| --- | --- | --- | --- |
| Not started | Task created, no work yet | System or creator | Default for every new task |
| Waiting on client | Documents or data pending from client | Assignee | Must enter next follow-up date |
| In progress | Work being done in office | Assignee | — |
| Ready for review | Prepared, waiting for check | Assignee | Reviewer gets an in-app notice |
| Filed / Completed | Filed or work delivered | Partner or manager | Acknowledgement number required for returns; completed_on saved |
| Not applicable | No work this period (e.g. client closed, nil not required) | Partner or manager | Reason required; excluded from overdue counts |

A task is **overdue** when today is past its due date (or extended due date) and its status is not "Filed / Completed" or "Not applicable".

## 8. Build phases and acceptance tests

Build in eight phases, in order. A phase is done only when every acceptance test passes in Sagar's own testing.

| Phase | Build | Requirements | Acceptance test |
| --- | --- | --- | --- |
| 1 | Project setup, database, login, roles | Sections 2, 3, 4 | Partner and a staff user log in; staff cannot open the user settings page |
| 2 | Client master and Excel import | C1–C5 | Import the firm's real client list; errors shown for bad PAN/GSTIN rows |
| 3 | Compliance types, due-date calendar, mapping | Section 5, M1–M3, S1–S6 | GSTR-3B mapped to 20 clients in one bulk action; an extension updates the calendar |
| 4 | Manual tasks, statuses, activity log | T1–T7, Section 7 | Staff sees only own tasks; staff cannot mark "Filed / Completed" |
| 5 | Recurring task engine | R1–R5 | Running it twice creates no duplicates; extension updates open tasks |
| 6 | Dashboard | D1–D5 | Counts match the filtered task lists |
| 7 | Follow-ups and templates | F1–F8 | WhatsApp opens with correct number and message; email arrives; both logged |
| 8 | Daily emails and in-app notices | N1–N3 | Morning emails arrive at 8:00 AM IST with correct items |

After Phase 8: run the app alongside Turia for one full month (one GST cycle) before relying on it alone.

## 9. Security, backups and other requirements

Client PAN, GSTIN and contact data is confidential, so access control and backups are built in from Phase 1.

| Area | Requirement |
| --- | --- |
| Access | Login by email and password; password reset by email; session ends after 12 hours |
| Permissions | Enforced in the database (Row Level Security), not only on screen |
| Data location | Supabase project in the Mumbai region |
| Backups | Daily automatic backup; monthly Excel export of clients and tasks kept in the firm's drive |
| Audit | Every status change, reassignment, due-date change and delete recorded |
| Deletion | Soft delete only; partner can restore |
| Performance | Task list loads in under 2 seconds for 5,000 tasks |
| Devices | Works on Chrome and Edge desktop; usable on mobile browser |
| Language | Screens in English; follow-up templates in English and Gujarati |
| Users | Up to 25 users without changes |

## 10. Future scope (not for v1)

WhatsApp Business API, client portal for document upload, billing and timesheets, DSC register, multi-firm subscription version.

## 11. Notes for working in this repository

- **Run locally:** copy `.env.example` to `.env.local`, fill in the Supabase values, then `npm install` and `npm run dev`.
- **Checks before every commit:** `npm run lint`, `npm run typecheck`, `npm run test:unit`, `npm run test:db`, `npm run build`.
- **Database changes** go in a new numbered file in `supabase/migrations/` (never edit one that has already been run). The owner runs each new file once in the Supabase SQL Editor, so tell him exactly which file to run. Add tests for new rules to `supabase/tests/rls.test.mjs` (runs on an in-memory Postgres, no Supabase needed).
- **Supabase clients:** `src/lib/supabase/server.ts` acts as the signed-in user (RLS applies) and is the default. `src/lib/supabase/admin.ts` uses the secret key and bypasses RLS: use it only after checking the role in code, and only for Auth admin work such as creating logins.
- **Roles in code:** `src/lib/session.ts` (`requireSession`) gives the signed-in user and role. Pages still check the role so users see a clear "Not allowed" message, but the database is what actually enforces it.
- **Dates and amounts:** use `formatDate` and `formatAmount` from `src/lib/format.ts`.
- **Session length:** `src/middleware.ts` signs users out 12 hours after they signed in.
- **Client checks:** PAN, GSTIN (with check digit), TAN, CIN/LLPIN and mobile rules live in `src/lib/clients.ts` and are shared by the form and the Excel import; the database repeats the format checks (`0003_phase2_clients.sql`).
- **AOP type and foreign numbers (0026_aop_client_type.sql):** client type `aop` (PAN 4th letter A) is in `CLIENT_TYPES` and the database check on `clients.type`; the Excel drop-down is built from `CLIENT_TYPES`. Client mobile / WhatsApp numbers go through `normalizePhone`: Indian mobiles are saved as 10 digits, foreign ones as `+` and country code (`+17325550123`); a US number may also be typed as 1 and 10 digits. A 10-digit number without a country code is always read as Indian. `whatsappNumber` in `src/lib/followups.ts` adds 91 only to Indian numbers. Team mobiles (Users page) stay Indian only (`normalizeMobile`).
- **Compliance rules:** period labels and due-date rules live in `src/lib/compliance.ts`. A rule is stored as text like `M+1:20` (day 20, one month after the period ends; day 31 = last day), with optional `; Mar=M+2:31` (different rule for the period ending in March) and `; skip=quarter-end`. A task's `due_date` holds the effective date; changing a calendar date or extension moves every open task of that compliance and period (database trigger in `0005_phase3_compliance.sql`), and `due_date_changes` logs who changed what.
- **Task workflow:** status moves live in `src/lib/tasks.ts` (`canMove`, `nextStatuses`) and are repeated in the database (`guard_task_changes` in `0006_phase4_tasks.sql`). Waiting on client needs `next_follow_up_on`; Not applicable needs `status_reason`; Filed needs `acknowledgement_no` when the compliance type has `requires_ack`, and sets `completed_on` (the "Filed on" date, entered when filing, never in the future). Once filed, a return's ARN cannot be cleared and only a partner or manager can change the ARN or filing date (`0012_arn_filing_date.sql`). A partner or manager may reopen a closed task. New tasks with a compliance copy its checklist into `task_documents` (trigger).
- **Recurring engine:** `generate_recurring_tasks(p_preview, p_days)` in `0007_phase5_recurring.sql` does preview and create in one place: active mappings of active clients, periods whose effective due date is within the next 30 days and inside the mapping's start/end period, skipping any client + compliance + period that already has a task (deleted ones included). Assignee = mapping's, else the client's default staff. Each run is logged in `task_generation_runs` (`run_by` null = daily job). The daily job is `src/app/api/cron/daily/route.ts` (Vercel Cron at 01:30 UTC, `CRON_SECRET` bearer, secret-key client): it fills every firm's calendar (`fillCalendar`) and then runs the engine for all firms.
- **Dashboard:** counts and staff workload come from `dashboard_summary(p_today)` in `0008_phase6_dashboard.sql` (runs as the user, so RLS gives staff their own workload). Each count uses the same rule as a task list filter (`/tasks?due=overdue|week|followup|done`, `?status=...`), so clicking a count shows the same number of tasks; change both together. The status grid logic is `buildGrid` in `src/lib/dashboard.ts`.
- **Follow-ups:** message templates (`message_templates`, English / Gujarati, fields like `{client_name}` `{documents}`) are edited at `/settings/templates`; filling and WhatsApp links live in `src/lib/followups.ts`. The task page's "Request documents" card opens wa.me (logged on click), sends email (`src/lib/email.ts`, SMTP env vars) or logs a call, all through `log_follow_up()` in `0009_phase7_followups.sql`, which also sets the next follow-up date and can move the task to Waiting on client. While `EMAIL_TEST_TO` is set every email goes to that address instead of the client or team member; from the date in `EMAIL_TEAM_LIVE_FROM` (IST) team emails go out for real while client emails stay in test mode (`src/lib/email-mode.ts`; every `sendEmail` call says `audience: "team" | "client"`). Automatic reminders (partner turns them on in Firm settings, off by default) are sent by the daily job via `sendAutoReminders` (`src/lib/reminders.ts`); `due_auto_reminders()` picks the tasks.
- **Speed:** keep these when adding pages. Start a page's queries together with `requireSession()` (`Promise.all`), never one after another; RLS keeps it safe. Fewer requests matter more than fast ones: after about 30 s without use, each separate Supabase request waits ~0.5 s to reopen a connection (measured 19-12-2026). So `getSession` is one request (`app_context()`: user, firm name, permissions, unread notices; the layout reads `session.unread`), pick lists come from one `pageLists({...})` call (`src/app/(app)/page-lists.ts`, `page_lists()`), and the dashboard is one `dashboard_data()` call (all in `0019_page_data.sql`; change it with the task filters it mirrors). Pages whose main query depends on permissions start it with `provisionalSession()` and fetch again only if the real filters differ (task list, client list, calendar). The old separate requests remain as a fallback when the database lacks 0019. Do NOT add a `loading.tsx`: after a page refresh it left save buttons stuck on "Saving…" although the change was saved (found 27-12-2026, Next 15.5). Click feedback comes from the bar in `src/components/navigation-progress.tsx` and the spinner in `nav-link.tsx`. Buttons in server-rendered forms use `SubmitButton` (`src/components/ui/submit-button.tsx`) so they show "Saving…". `next.config.ts` keeps visited pages for 30 s (`staleTimes`); any save that calls `revalidatePath` clears that. RLS rules call `(select public.auth_firm_id())` etc. so they run once per query (`0010_speed_rls.sql`); new rules must do the same.
- **Daily emails and notices (Phase 8):** the 8 AM emails are a second Vercel Cron, `src/app/api/cron/morning/route.ts` at 02:30 UTC (Vercel Hobby runs it some time in that hour, so 8:00–8:59 IST). Text and the designed HTML version (inline-styled tables, 600px max, task cards link to each task, max 40 cards) are built in `src/lib/morning.ts` (staff: own overdue + due in 7 days, no email if none; partner: dashboard counts, per-person counts, overdue list) from `morning_digest(firm, today)` in `0011_phase8_notifications.sql`; `src/lib/morning-send.ts` sends them and `morning_email_log` allows one per person per kind per day. Partners turn them on/off and can "Send today's emails now" in Firm settings. In-app notices (`notifications`) are made only by the `tasks_notify` trigger: assigned by someone else, sent back from review, ready for your review (reviewer). Tasks made by the daily job (no signed-in user) make no notice. The header shows the unread count; `/notifications` lists them.
- **Role permissions:** a partner switches what Manager and Staff may do in the "What each role can do" table on the Users page (`role_permissions`, `has_perm()` in `0013_role_permissions.sql`; starting values = the original rules). RLS and triggers call `has_perm('...')`, never `is_partner_or_manager()`, for these; pages use `can(session, "...")` from `src/lib/session.ts`. Keys and table rows live in `src/lib/permissions.ts` and `src/lib/role-access.ts`; add a new permission in all three places. Users and firm settings stay partner-only. "Give work to others" (`tasks_assign`) only counts with "See all tasks" (`tasks_all`).
- **Task lifecycle (0014_task_lifecycle.sql):** the task page's "Next step" card (`NextStepForm` in `src/app/(app)/tasks/[id]/forms.tsx`) shows one button per allowed move (Start work, Send for review, Approve and mark filed, Send back for correction…). Sending back needs a note (shown to the assignee in a red banner); sending for review asks for a reviewer, and the database gives the firm's first partner if none. Whoever has `tasks_close` may file straight from In progress. `tasks.status_changed_at` (set by the `tasks_stage_time` trigger) drives "N days in this stage"; `STUCK_AFTER_DAYS` in `src/lib/tasks.ts` and `stuckFilter()` in `tasks/query.ts` define "Stuck" (task filter `?due=stuck`, dashboard card). `?due=review` = ready for review by me or no reviewer.
- **Editing task details:** there is no "Edit details" form. Title (header) and each row of the Details card are click-to-edit (`InlineEdit` in `src/app/(app)/tasks/[id]/inline-edit.tsx`, one field at a time through `saveTaskField` in `tasks/actions.ts`; allowed fields are `EDITABLE_FIELDS` in `src/lib/tasks.ts`). The history is written by the `log_task_activity` trigger (`0015_more_task_history.sql`): status, reassignment, reviewer, due date, title, priority, remarks, ARN and filing-date corrections, archive/unarchive.
- **Menu order:** Dashboard, Clients, Tasks, Calendar (Sagar, 01-01-2027); the phone menu follows the same list in `layout.tsx`.
- **Phase status:** All eight phases built. Next: Sagar's testing, then running alongside Turia for one GST cycle.
- **Task calendar:** `/calendar` (menu, everyone) shows tasks on their `due_date`: a month grid on desktop and one week at a time on phones (`?d=YYYY-MM-DD` picks the month, week and selected day). Staff see only tasks assigned to them; whoever has `tasks_all` can pick a person (`?staff=<id>|none`). Date and colour helpers are in `src/lib/calendar.ts` (overdue = open and past due, same rule as the task list). No database change.
- **No client groups:** Sagar chose to remove "Group" (18-12-2026). It is gone from the client form, list, page, bulk mapping and Excel template/export; the unused `clients.group_name` column stays in the database (no migration). A client with several GSTINs under one PAN stays one client.
- **Client tags (0017_client_tags.sql):** `clients.tags text[]`, several short labels per client (e.g. "ITR only", "Family returns"), max 10, 30 characters each; the `clients_clean_tags` trigger tidies them and `search_text` includes them. `client_tags()` lists the firm's tags with counts; `set_client_tag()` adds/removes one tag on many clients (runs as the user, so RLS decides). The firm's tag list is `client_tag_list` (0018_tag_list.sql), managed at Settings > Client tags (`/settings/tags`: add, rename, remove; rename/remove change every client via `rename_client_tag()` / `remove_client_tag()`). The client form ticks tags from that list (`clients/tag-picker.tsx`, no typing, Sagar's choice) and the bulk bar picks from it. A tag saved on a client that is not in the list (Excel import) is added to it by the `clients_add_new_tags` trigger. `client_tags()` now reads the list (with id and counts, 0 included). Parsing and same-spelling matching live in `src/lib/clients.ts` (`parseTags`, `matchTagSpelling`), shared by the form, the Excel import/export ("Tags" column, comma-separated; old "Group" headings import as tags) and the client list's tick-and-tag bar (`clients/bulk-tags.tsx`). Filter `?tag=` works on the client list, task list (inner join on the client), bulk mapping and the dashboard status grid. Dashboard counts are not filtered by tag.
- **Reviewer access (0021_reviewer_access.sql):** the person chosen as reviewer can open that task (`can_see_task`) without "See all tasks", and change it only from Ready for review onwards (`can_work_on_task`, `REVIEWER_STATUSES` in `src/lib/tasks.ts`, `canWork` on the task page); before that they look and comment. Their own list, dashboard counts, stuck work, grid and calendar stay "assigned to me" (`TaskFilters.own`, `dashboard_summary`, `dashboard_data`); tasks to review are in `?due=review` and the dashboard's "Waiting for your review" card.
- **Collapsible side menu:** on desktop the round button on the menu's edge (or Ctrl+B) makes the side menu narrow, icons only, and lets pages use the full width (up to 100rem). Open width is 13rem (Sagar wanted it only as wide as its text). `SidebarFrame` / `useSidebar` in `src/app/(app)/sidebar.tsx`; the choice is kept in the `sidebar` cookie (`src/lib/sidebar.ts`, read by the layout so there is no flicker). Phones keep the bottom menu.
- **Install as an app:** `src/app/manifest.ts` (served at `/manifest.webmanifest`, public in `src/middleware.ts`) and the icons in `public/icons/` (SBS badge, white SBS over a green line on brand blue, same as `BrandBadge`) make Chrome and Edge show "Install" in the address bar; the app then opens in its own window at `/dashboard`. No service worker (Chrome and Edge no longer need one to install), so nothing is cached offline.
- **Firm branding (01-01-2027):** Sagar's brand sheet: blue `#0a4d5f`, green `#73c344`, white, Montserrat. Colours are set once in `src/app/globals.css` (`brand`, `brand-dark`, `brand-green`); the `indigo-*` shades the screens use for the accent are redefined there as shades of the brand blue, so `indigo-600` is `#0a4d5f`. Green is only a small accent on brand blue (unreadable on white, and there it would look like "done"). Status colours (red, amber, violet, sky, emerald) are not brand colours and stay. Montserrat (`font-heading`) is for the firm name, headings and buttons; tables and forms stay in Inter because it is narrower. The name with the line and "Chartered Accountants" is `BrandLockup` in `src/components/ui/brand.tsx`. Emails repeat the colours in `src/lib/morning.ts`.
- **Compact task search:** the task list shows one search line (title search, Search, a "Filters" button with the number of filters in use, Clear, count); the other filters open under it (`FilterBar` in `src/components/ui/filter-bar.tsx`, closed on every page load, Sagar's choice 21-12-2026). Filters in use show as removable "Filtered by" chips; Status and Due are left out of the chips when a quick button above already shows them.
- **Go-live fixes (0020_golive_fixes.sql):** when a client gets its first GSTIN, or a mistyped one is corrected (`gstin_is_correction()`: same state, at most 4 characters different), its GST tasks and mappings move to the new GSTIN so the engine never makes the return twice; removing a mapping's only GSTIN switches that mapping off. The engine never assigns to a person whose login is off (falls back to the default staff, else unassigned). Automatic reminders need at least one pending document. New client codes skip numbers of archived clients. Sign-out is for that device only.
- **Lists over 1,000 rows:** Supabase returns at most 1,000 rows per request whatever `.limit()` says. Use `fetchAll()` (`src/lib/supabase/fetch-all.ts`) for lists that can grow longer.
- **Reviewer per client (0022_client_reviewer.sql):** `clients.default_reviewer_id` (a partner or manager) is set on the client form or in the "Reviewer" column of the Excel template/import/export. Recurring tasks start with it (`task_stage_time` trigger, `client_reviewer()`), the New task form pre-fills it, and a task sent for review without a reviewer goes to it before falling back to the first partner. Changing it does not touch tasks that already have a reviewer. The template's "Assigned staff" and "Reviewer" cells have a drop-down of the firm's active users (names on its "Team" sheet).
- **Editing users:** on the Users page a partner clicks "Edit" beside a name (`settings/users/user-row.tsx`, `updateUser`) to change the name and mobile, their own included. The email is the login and is not editable there. Mobiles are saved as 10 digits (`normalizeMobile`).
- **Composition GST (0023_composition_gst.sql):** each GSTIN's scheme (`clients.gstin_info`) is monthly, qrmp or composition. Only composition GSTINs get CMP08 and GSTR4 by default; GSTR1, GSTR3B, their QRMP versions, PMT06 and GSTR9 never go to them by default (a blank scheme counts as regular). Rules: `gstCompositionFits`, `gstSchemeFits`, `defaultMappingGstins` in `src/lib/gst.ts`, repeated in SQL (`gst_composition_fits`, `gst_scheme_fits`, `default_mapping_gstins`); change both together. Bulk mapping leaves out clients on the wrong side (`gstFitsClient`); on the client's Compliances tab a person may still tick one, with a "Please check" note unless it has a last period. Changing the scheme of an existing GSTIN does not change its mappings.
- **Go-live due dates (0025_golive_due_dates.sql):** TCS returns now follow the TDS return dates; AOC-4 and MGT-7 for FY 2025-26 are extended to 31-01-2027. The due-date calendar opens on "Today and later" (past dates under "All dates"). Do not delete past due dates: the daily fill (`fillCalendar`) would add them again, and they never make tasks. `defaultStartPeriod` also counts periods the calendar shows as extended to today or later (`openExtensions` in `src/lib/compliance-db.ts`), so a new mapping includes them.
- **Office holidays (0024_holidays.sql):** the task calendar stripes every Sunday (worked out in code, not stored) and the days in `firm_holidays`, managed at Settings > Holidays (`/settings/holidays`, needs `compliance_setup`; everyone in the firm can see them). Helpers are in `src/lib/holidays.ts` (`holidayOn`). Holidays only mark days: they never move a task, a due date or the recurring engine.
- **Filtering and sorting client lists:** the client list sorts by any column (see "Client list columns") and its Tag filter has "No tag" (`NO_TAG` in `src/lib/clients.ts`). On "Map a compliance to many clients" the tag filter and sorting sit above the client table and work in the browser (`bulk-form.tsx`), so ticks are kept; ticked clients hidden by the filter are still applied, and the page says how many.
- **Reviewer per compliance and in bulk (0027_compliance_reviewer.sql):** `client_compliances.reviewer_id` (a partner or manager; blank = the client's reviewer) is set in the "Reviewer" column of the client's Compliances tab or on "Map a compliance to many clients". In bulk it is changed on the task list: tick tasks, "Change reviewer to" beside "Reassign to", with an optional tick that also saves it on those clients' compliances for future tasks. Sagar did not want a separate "Change reviewers" page (31-12-2026, removed). `task_reviewer(client, type)` gives the order used for recurring tasks and for tasks sent for review without a reviewer: the compliance's, the client's, then the first partner. `set_reviewers()` changes compliances (`p_types`) or the clients' own reviewer (`p_types` null) and, if ticked and the person has `tasks_assign`, their open tasks. Who may review: `canReview` in `src/lib/reviewers.ts`. The same person may do and review a task; the screens only warn.
- **Work steps inside a task (0028_task_steps.sql):** what the team does ("Bills booking", "Bank reco"), separate from the document checklist, which is what the client must send and feeds the follow-up message. `compliance_steps` = standard list per compliance, edited on the compliance type page and saved only through `save_compliance_steps()`; `client_compliances.steps_off` / `steps_extra` = what differs for one client (Compliances tab); `task_steps` = a task's own steps (pending / done / not_needed, who and when), copied when the task is created by the `tasks_steps_copy` trigger. `tasks.steps_total` / `steps_done` are kept by a trigger for the lists ("2 of 4 done", not-needed steps left out of both). The database refuses Ready for review and Filed while a step is pending, locks the steps of closed tasks, and moves a Not started task to In progress on its first tick. Changing a list can also change open tasks (`sync_open_task_steps()`: not those in review or closed; ticked steps and steps added by hand are kept). Who may tick = `can_work_on_task`; removing a step needs `tasks_archive`. Steps have no own person or due date (offered to Sagar, not decided); these would be new columns on `task_steps` and `compliance_steps`. Helpers: `src/lib/steps.ts`, editor `src/components/ui/steps-editor.tsx`.
- **Selects in forms that save with `action={...}`:** use `defaultValue`, not `value`. React resets the form after saving, and a select with `value` then shows its first option (found 31-12-2026).
- **Task list columns and sorting:** the adjustable-column code (cookie, order, widths, picker, headings) is shared with the client list: `src/lib/table-columns.ts` and `src/components/ui/columns.tsx`. Every task detail is its own column (`TASK_COLUMNS` in `src/lib/task-columns.ts`; to add one, add it there, in `Cell` in `tasks/task-table.tsx` and in the Excel export). Each person ticks, reorders ("Columns" button) and resizes (drag a heading's right edge) their own; the set-up is kept in the `task_columns` cookie, so it is per computer. Task is always first and shown. `?sort=column|-column` sorts the whole list, not just the page (default `due`, blanks always last), and the Excel export follows it. Columns in `DB_SORT` are sorted by the database; status (workflow order), priority, period (calendar order), days in status, steps, documents and tags are sorted in memory by `sortTasks` after reading all matching tasks. Received documents are read only when needed and, except in the default order, in a second request for the tasks on the page: reading them inside a sorted request took 4 s for 5,600 tasks. Phones keep the cards and sort from Filters > Sort by.
- **Wide tables:** put every table in `TableScroll` (`src/components/ui/table-scroll.tsx`), never in a plain `overflow-x-auto` box. Its sideways scroll bar stays at the bottom of the screen while the table is in view (styles in `globals.css`), because Sagar could not find one at the end of a long list (01-01-2027). No parent may have `overflow-hidden`, or the bar stops sticking. Touch screens swipe instead. Lists that can be long also get `tall`: an up-and-down bar at the table's right edge and headings that stay in view (Sagar wanted Clients to match Tasks). The task Board uses the same box from tablet size up (Sagar, 02-01-2027); on phones it keeps swiping by column.
- **Client list columns:** same as the task list: every client detail is a column (`CLIENT_LIST_COLUMNS` in `src/lib/client-columns.ts`; to add one, add it there and in `Cell` in `clients/client-table.tsx`), ticked, reordered and resized per computer (`client_columns` cookie), Name always first. `?sort=column|-column` sorts the whole list, blanks last, and the Excel export follows it (its columns stay those of the import template). Columns in `CLIENT_DB_SORT` are sorted by the database, GSTIN, GST filing, tags and status in memory by `sortClientList`. The tick boxes are read from the page by `BulkTagForm`, which counts only ticked clients still on the page.
- **Client mix (partner only):** the "Client mix" button on the Clients page opens `/clients/mix`: active clients by type, by kind of work (a client counts once per category) and a type × compliance table; any number opens the list of those clients. Checked with `session.user.role === "partner"`, not a role permission (Sagar, 02-01-2027). It counts compliances that are switched on and whose last period is not over. Logic: `buildClientMix` in `src/lib/client-mix.ts`. No database change.
