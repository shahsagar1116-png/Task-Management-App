// Checks the Row Level Security rules in supabase/migrations against an in-memory
// Postgres (PGlite). Run with: npm run test:db
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
const db = new PGlite();
const q = (s, p) => db.query(s, p);
await db.exec(`
-- Minimal stand-in for what Supabase provides.
create role anon nologin; create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to authenticated, anon;
grant usage on schema public to authenticated, anon;
`);
// Run every migration in order.
const dir = new URL("../migrations/", import.meta.url);
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
  await db.exec(fs.readFileSync(new URL(f, dir), "utf8"));
}
await db.exec(`

insert into auth.users values
 ('11111111-1111-1111-1111-111111111111','p@x.com'),
 ('22222222-2222-2222-2222-222222222222','m@x.com'),
 ('33333333-3333-3333-3333-333333333333','s@x.com'),
 ('44444444-4444-4444-4444-444444444444','s2@x.com'),
 ('99999999-9999-9999-9999-999999999999','other@y.com');
`);
console.log((await q(`select public.bootstrap_partner('P@x.com','Partner','Firm A') r`)).rows[0].r);
await q(`select public.bootstrap_partner('other@y.com','Other','Firm B')`);
const firmA = (await q(`select id from firms where name='Firm A'`)).rows[0].id;
await db.exec(`insert into users (id, firm_id, name, email, role) values
 ('22222222-2222-2222-2222-222222222222','${firmA}','Mgr','m@x.com','manager'),
 ('33333333-3333-3333-3333-333333333333','${firmA}','Staff','s@x.com','staff'),
 ('44444444-4444-4444-4444-444444444444','${firmA}','Staff2','s2@x.com','staff');`);

const P='11111111-1111-1111-1111-111111111111', M='22222222-2222-2222-2222-222222222222', S='33333333-3333-3333-3333-333333333333', S2='44444444-4444-4444-4444-444444444444', O='99999999-9999-9999-9999-999999999999';
let pass = 0, fail = 0;
async function as(uid, sql) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub','${uid}',false); set role authenticated;`);
  try { return { rows: (await q(sql)).rows }; } catch (e) { return { error: e.message }; }
  finally { await db.exec(`reset role;`); }
}
function check(name, cond, detail) { if (cond) pass++; else { fail++; console.log("FAIL", name, JSON.stringify(detail)); } }

let r;
r = await as(S, `select count(*)::int n from users`); check("staff sees firm users only", r.rows?.[0].n === 4, r);
r = await as(O, `select count(*)::int n from users`); check("other firm isolated", r.rows?.[0].n === 1, r);
r = await as(S, `insert into users (id, firm_id, name, email, role) values ('${O}','${firmA}','x','x','partner')`); check("staff cannot add user", !!r.error, r);
r = await as(S, `update users set role='partner' where id='${S}' returning id`); check("staff cannot change own role", r.rows?.length === 0, r);
r = await as(M, `update users set role='partner' where id='${S}' returning id`); check("manager cannot change roles", r.rows?.length === 0, r);
r = await as(P, `update users set name='New name', mobile='9876543210' where id='${S2}' returning name, mobile`); check("partner can edit name and mobile", r.rows?.[0]?.mobile === "9876543210" && r.rows[0].name === "New name", r);
r = await as(M, `update users set name='x' where id='${S2}' returning id`); check("manager cannot edit a user", r.rows?.length === 0, r);
r = await as(P, `update users set name='x' where id='${O}' returning id`); check("partner cannot edit another firm's user", r.rows?.length === 0, r);
r = await as(P, `update users set role='manager' where id='${S2}' returning id`); check("partner can change role", r.rows?.length === 1, r);
await as(P, `update users set role='staff' where id='${S2}'`);
r = await as(S, `insert into clients (name) values ('C1') returning id`); check("staff cannot add client", !!r.error, r);
r = await as(M, `insert into clients (name) values ('C1') returning id, firm_id`); check("manager adds client, firm filled", r.rows?.[0]?.firm_id === firmA, r);
const C = r.rows[0].id;
r = await as(M, `update clients set is_deleted=true where id='${C}'`); check("manager cannot soft delete", !!r.error, r);
r = await as(P, `delete from clients where id='${C}' returning id`); check("no hard delete", r.rows?.length === 0 || !!r.error, r);
r = await as(O, `select * from clients`); check("other firm cannot see client", r.rows?.length === 0, r);
r = await as(M, `insert into tasks (client_id, title, assigned_to) values ('${C}','T for S','${S}') returning id`); const T1 = r.rows[0].id;
r = await as(M, `insert into tasks (client_id, title, assigned_to) values ('${C}','T for S2','${S2}') returning id`); const T2 = r.rows[0].id;
r = await as(S, `select title from tasks`); check("staff sees own tasks only", r.rows?.length === 1 && r.rows[0].title === "T for S", r);
r = await as(S, `insert into tasks (title, assigned_to) values ('mine','${S}') returning id`); check("staff creates own task", r.rows?.length === 1, r);
r = await as(S, `insert into tasks (title, assigned_to) values ('theirs','${S2}') returning id`); check("staff cannot create for others", !!r.error, r);
r = await as(S, `update tasks set status='ready_for_review' where id='${T1}' returning status`); check("cannot skip from Not started to review", !!r.error, r);
r = await as(S, `update tasks set status='in_progress' where id='${T1}' returning status`); check("staff starts work", r.rows?.[0]?.status === "in_progress", r);
r = await as(S, `update tasks set status='ready_for_review' where id='${T1}' returning status`); check("staff moves to review", r.rows?.[0]?.status === "ready_for_review", r);
r = await as(S, `update tasks set status='filed' where id='${T1}'`); check("staff cannot file", !!r.error, r);
r = await as(S, `update tasks set assigned_to='${S2}' where id='${T1}'`); check("staff cannot reassign", !!r.error, r);
r = await as(S, `update tasks set status='in_progress' where id='${T2}' returning id`); check("staff cannot touch others' task", r.rows?.length === 0, r);
r = await as(M, `update tasks set status='filed', due_date='2026-12-20' where id='${T1}' returning id`); check("manager files", r.rows?.length === 1, r);
r = await as(S, `update tasks set completed_on='2026-01-01' where id='${T1}'`); check("staff cannot change filing date", /not allowed/.test(r.error ?? ""), r);
r = await as(S, `select action, old_value, new_value, user_id from task_activity where task_id='${T1}' and action <> 'reviewer_change' order by at, action`);
check("activity logged & visible to assignee", r.rows?.length === 5, r); // plus the reviewer the database filled in on review
r = await as(S, `select * from task_activity where task_id='${T2}'`); check("staff cannot see others' activity", r.rows?.length === 0, r);
r = await as(S, `insert into task_activity (task_id, user_id, action, comment) values ('${T1}','${S}','comment','hi') returning id`); check("staff comments own task", r.rows?.length === 1, r);
r = await as(S, `insert into task_activity (task_id, user_id, action, new_value) values ('${T1}','${S}','status_change','filed')`); check("staff cannot forge activity", !!r.error, r);
r = await as(S, `select public.bootstrap_partner('s@x.com','x','Firm A')`); check("staff cannot run bootstrap", !!r.error, r);
r = await as(M, `insert into compliance_types (code,name,category,frequency) values ('TESTCT','Test type','GST','monthly') returning id`); const CT = r.rows?.[0]?.id; check("manager adds compliance type", !!CT, r);
r = await as(M, `insert into tasks (client_id, compliance_type_id, period_label, title) values ('${C}','${CT}','Nov-2026','a'),('${C}','${CT}','Nov-2026','b')`); check("unique task per period", !!r.error && /unique|duplicate/.test(r.error), r);
r = await as(S, `insert into follow_ups (task_id, client_id, channel, sent_by) values ('${T1}','${C}','whatsapp','${S}') returning id`); check("staff logs follow-up on own task", r.rows?.length === 1, r);
r = await as(S, `insert into follow_ups (task_id, client_id, channel, sent_by) values ('${T2}','${C}','whatsapp','${S}')`); check("staff cannot log on others' task", !!r.error, r);
// Phase 2: client master
r = await as(M, `insert into clients (name, pan) values ('Bad PAN', 'ABCDE1234')`); check("bad PAN refused", !!r.error, r);
r = await as(M, `insert into clients (name, gstins) values ('Bad GSTIN', '{24ABCDE1234F1Z}')`); check("bad GSTIN refused", !!r.error, r);
r = await as(M, `insert into clients (name, tan) values ('Bad TAN', 'AHMA1234')`); check("bad TAN refused", !!r.error, r);
r = await as(M, `insert into clients (name) values ('  ')`); check("blank name refused", !!r.error, r);
r = await as(M, `insert into clients (name, client_code, type, pan, gstins, tan, cin_llpin) values ('Shah Traders','C0001','firm','AAAFS1234K','{24AAAFS1234K1Z5,27AAAFS1234K1Z1}','AHMS12345B','AAB-1234') returning id, search_text`);
check("good client saved", r.rows?.length === 1, r);
const C2 = r.rows?.[0]?.id;
check("search text has GSTIN", r.rows?.[0]?.search_text.includes("27aaafs1234k1z1"), r);
r = await as(M, `insert into clients (name, client_code) values ('Dup','C0001')`); check("duplicate client code refused", !!r.error, r);
r = await as(S, `select name from clients where id='${C2}'`); check("staff can read clients", r.rows?.length === 1, r);
r = await as(S, `update clients set name='x' where id='${C2}' returning id`); check("staff cannot edit client", r.rows?.length === 0, r);
r = await as(M, `update clients set group_name='Shah Group' where id='${C2}' returning search_text`); check("manager edits client, search updated", r.rows?.[0]?.search_text.includes("shah group"), r);
r = await as(P, `update clients set is_deleted=true where id='${C2}' returning id`); check("partner soft deletes client", r.rows?.length === 1, r);
r = await as(P, `update clients set is_deleted=false where id='${C2}' returning id`); check("partner restores client", r.rows?.length === 1, r);
r = await as(O, `update clients set name='x' where id='${C2}' returning id`); check("other firm cannot edit client", r.rows?.length === 0, r);
// Client code format (0004)
r = await as(M, `update firms set client_code_prefix='SBS' returning id`); check("manager cannot change code format", r.rows?.length === 0, r);
r = await as(P, `update firms set client_code_prefix='SBS', client_code_digits=3 returning client_code_prefix`); check("partner sets code format", r.rows?.[0]?.client_code_prefix === "SBS", r);
r = await as(P, `update firms set client_code_prefix='sb s'`); check("bad prefix refused", !!r.error, r);
// Phase 3: compliance types, due-date calendar, mapping
r = await as(P, `select code, default_due_rule, annual_label, default_checklist from compliance_types where code in ('GSTR3B','ITR','ADHOC') order by code`);
check("compliance list seeded for the firm", r.rows?.length === 3 && r.rows[1].default_due_rule === "M+1:20" && r.rows[2].annual_label === "AY", r);
check("GSTR-3B checklist seeded", r.rows?.[1]?.default_checklist.includes("Bank statement"), r);
r = await as(O, `select count(*)::int n from compliance_types`); check("other firm has its own list", r.rows?.[0].n === 19, r);
r = await as(S, `insert into compliance_types (code,name,category,frequency) values ('NEWX','x','GST','monthly')`); check("staff cannot add compliance type", !!r.error, r);
r = await as(M, `insert into compliance_types (code,name,category,frequency) values ('bad code','x','GST','monthly')`); check("bad compliance code refused", !!r.error, r);
r = await as(S, `select public.seed_compliance_types('${firmA}')`); check("staff cannot run seed", !!r.error, r);
const G3B = (await as(M, `select id from compliance_types where code='GSTR3B'`)).rows[0].id;
r = await as(S, `insert into due_dates (compliance_type_id, period_label, due_date) values ('${G3B}','Nov-2026','2026-12-20')`); check("staff cannot add due date", !!r.error, r);
r = await as(M, `insert into due_dates (compliance_type_id, period_label, period_start, period_end, due_date) values ('${G3B}','Nov-2026','2026-11-01','2026-11-30','2026-12-20') returning id`);
const DD = r.rows?.[0]?.id; check("manager adds due date", !!DD, r);
r = await as(M, `insert into due_dates (compliance_type_id, period_label, due_date) values ('${G3B}','Nov-2026','2026-12-21')`); check("one due date per compliance + period", !!r.error, r);
// Mapping
r = await as(S, `insert into client_compliances (client_id, compliance_type_id, assigned_to, start_period) values ('${C}','${G3B}','${S}','Nov-2026')`); check("staff cannot map compliance", !!r.error, r);
r = await as(M, `insert into client_compliances (client_id, compliance_type_id, assigned_to, start_period) values ('${C}','${G3B}','${S}','Nov-2026'),('${C2}','${G3B}','${S}','Nov-2026') returning id`); check("manager maps compliance to clients", r.rows?.length === 2, r);
r = await as(M, `insert into client_compliances (client_id, compliance_type_id) values ('${C}','${G3B}')`); check("no duplicate mapping", !!r.error, r);
r = await as(S, `select count(*)::int n from client_compliances`); check("staff can read mappings", r.rows?.[0].n === 2, r);
r = await as(M, `select gstins from client_compliances where client_id='${C2}'`); check("GST mapping gets every GSTIN by itself", JSON.stringify(r.rows?.[0]?.gstins) === '["24AAAFS1234K1Z5","27AAAFS1234K1Z1"]', r);
r = await as(M, `update client_compliances set gstins='{24AAAFS1234K1Z5}' where client_id='${C2}' returning gstins`); check("mapping limited to one GSTIN", JSON.stringify(r.rows?.[0]?.gstins) === '["24AAAFS1234K1Z5"]', r);
// Extension updates open tasks
await as(M, `insert into tasks (client_id, compliance_type_id, period_label, title, assigned_to, due_date) values
  ('${C}','${G3B}','Nov-2026','GSTR-3B – Nov-2026','${S}','2026-12-20'),
  ('${C2}','${G3B}','Nov-2026','GSTR-3B – Nov-2026','${S}','2026-12-20')`);
const filedT = (await as(M, `select id from tasks where client_id='${C2}' and period_label='Nov-2026'`)).rows[0].id;
for (const st of ["in_progress", "ready_for_review"]) await as(M, `update tasks set status='${st}' where id='${filedT}'`);
r = await as(M, `update tasks set status='filed' where id='${filedT}'`); check("return needs acknowledgement no.", /acknowledgement/.test(r.error ?? ""), r);
r = await as(M, `update tasks set status='filed', acknowledgement_no=' AA2412260012345 ' where id='${filedT}' returning acknowledgement_no, completed_on`);
check("return filed with ack, completed_on saved", r.rows?.[0]?.acknowledgement_no === "AA2412260012345" && !!r.rows[0].completed_on, r);
r = await as(M, `update tasks set acknowledgement_no=null where id='${filedT}'`); check("filed return's ARN cannot be cleared", /ARN/.test(r.error ?? ""), r);
r = await as(M, `update tasks set completed_on='2999-01-01' where id='${filedT}'`); check("filing date cannot be in the future", /future/.test(r.error ?? ""), r);
r = await as(M, `update tasks set completed_on='2026-11-18', acknowledgement_no='AA2411260099999' where id='${filedT}' returning completed_on::text d`); check("manager corrects filing date and ARN", r.rows?.[0]?.d === "2026-11-18", r);
r = await as(M, `update tasks set remarks='x' where id='${filedT}' returning completed_on::text d`); check("other edits keep the filing date", r.rows?.[0]?.d === "2026-11-18", r);
r = await as(S, `select public.save_due_date('${DD}','2026-12-20','2026-12-27','CBIC notification 99/2026') n`); check("staff cannot extend", !!r.error, r);
r = await as(M, `select public.save_due_date('${DD}','2026-12-20','2026-12-27','CBIC notification 99/2026') n`); check("extension reports 1 open task changed", r.rows?.[0]?.n === 1, r);
r = await as(M, `select client_id, due_date::text d from tasks where compliance_type_id='${G3B}' and period_label='Nov-2026' order by client_id='${C}' desc`);
check("open task moved to extended date", r.rows?.[0]?.d === "2026-12-27", r);
check("filed task left alone", r.rows?.[1]?.d === "2026-12-20", r);
r = await as(M, `select action, old_value, new_value from task_activity where action='due_date_change' and new_value='2026-12-27'`); check("task due-date change in activity log", r.rows?.length === 1, r);
r = await as(M, `select field, old_value::text o, new_value::text n, note, user_id from due_date_changes where due_date_id='${DD}' order by at, field`);
check("due-date changes logged (who, old, new, note)", r.rows?.length === 2 && r.rows[1].field === "extended_due_date" && r.rows[1].n === "2026-12-27" && r.rows[1].user_id === M && r.rows[1].note.includes("CBIC"), r);
r = await as(M, `select public.save_due_date('${DD}','2026-12-20','2026-12-27','again') n`); check("saving again changes nothing", r.rows?.[0]?.n === 0, r);
r = await as(S, `select count(*)::int n from due_date_changes`); check("staff cannot read date log", r.rows?.[0].n === 0, r);
r = await as(M, `insert into due_date_changes (firm_id, due_date_id, field) values ('${firmA}','${DD}','due_date')`); check("date log cannot be forged", !!r.error, r);
r = await as(O, `select public.save_due_date('${DD}','2026-12-20',null,null) n`); check("other firm cannot change our dates", !!r.error, r);
// Phase 4: workflow rules
r = await as(M, `insert into tasks (client_id, title, assigned_to, status) values ('${C}','Skip ahead','${S}','in_progress')`); check("new task must start Not started", !!r.error, r);
r = await as(M, `insert into tasks (client_id, title, assigned_to) values ('${C}','   ','${S}')`); check("blank task title refused", !!r.error, r);
r = await as(M, `insert into tasks (client_id, compliance_type_id, period_label, title, assigned_to, due_date, source) values ('${C}','${G3B}','Dec-2026','GSTR-3B – Dec-2026','${S}','2027-01-20','recurring') returning id`);
const T4 = r.rows?.[0]?.id; check("manager creates task from compliance", !!T4, r);
r = await as(S, `select document_name, received from task_documents where task_id='${T4}' order by document_name`);
check("checklist copied to new task", r.rows?.length === 4 && r.rows.some((d) => d.document_name === "Bank statement"), r);
r = await as(S, `update task_documents set received=true where task_id='${T4}' and document_name='Bank statement' returning received_on`); check("staff ticks document, date saved", !!r.rows?.[0]?.received_on, r);
r = await as(S, `insert into task_documents (task_id, document_name) values ('${T4}','Cash book') returning id`); check("staff adds document to own task", r.rows?.length === 1, r);
r = await as(S, `insert into task_documents (task_id, document_name) values ('${T2}','Cash book')`); check("staff cannot add document to others' task", !!r.error, r);
r = await as(S, `update tasks set status='waiting_on_client' where id='${T4}'`); check("waiting needs follow-up date", /follow-up/.test(r.error ?? ""), r);
r = await as(S, `update tasks set status='waiting_on_client', next_follow_up_on='2026-12-10' where id='${T4}' returning status`); check("staff sets waiting with date", r.rows?.[0]?.status === "waiting_on_client", r);
r = await as(S, `select comment from task_activity where task_id='${T4}' and action='status_change'`); check("follow-up date in activity", r.rows?.[0]?.comment === "Next follow-up: 10-12-2026", r);
r = await as(S, `update tasks set due_date='2027-02-20' where id='${T4}'`); check("staff cannot move due date of recurring task", !!r.error, r);
r = await as(S, `update tasks set status='not_applicable', status_reason='nil' where id='${T4}'`); check("staff cannot mark not applicable", !!r.error, r);
r = await as(M, `update tasks set status='not_applicable' where id='${T4}'`); check("not applicable needs reason", /reason/.test(r.error ?? ""), r);
r = await as(M, `update tasks set status='not_applicable', status_reason='No sales this month' where id='${T4}' returning status`); check("manager marks not applicable", r.rows?.[0]?.status === "not_applicable", r);
r = await as(S, `update tasks set status='in_progress' where id='${T4}'`); check("staff cannot reopen", !!r.error, r);
r = await as(M, `update tasks set status='in_progress' where id='${T4}' returning status, status_reason`); check("manager reopens, reason cleared", r.rows?.[0]?.status === "in_progress" && r.rows[0].status_reason === null, r);
r = await as(M, `update tasks set status='filed' where id='${T4}'`); check("filing straight from In progress still needs the ARN", /acknowledgement/.test(r.error ?? ""), r);
r = await as(S, `insert into tasks (title, assigned_to, due_date) values ('Notice reply','${S}','2026-12-15') returning id`); const T5 = r.rows?.[0]?.id;
r = await as(S, `update tasks set due_date='2026-12-18' where id='${T5}' returning id`); check("staff moves due date of own manual task", r.rows?.length === 1, r);
for (const st of ["in_progress", "ready_for_review"]) await as(S, `update tasks set status='${st}' where id='${T5}'`);
r = await as(P, `update tasks set status='filed' where id='${T5}' returning completed_on`); check("ad-hoc task completes without ack", !!r.rows?.[0]?.completed_on, r);
r = await as(M, `update tasks set is_deleted=true where id='${T5}'`); check("manager cannot delete task", !!r.error, r);
r = await as(P, `update tasks set is_deleted=true where id='${T5}' returning id`); check("partner soft deletes task", r.rows?.length === 1, r);
r = await as(P, `update tasks set is_deleted=false where id='${T5}' returning id`); check("partner restores task", r.rows?.length === 1, r);
r = await as(O, `select count(*)::int n from tasks`); check("other firm sees no tasks", r.rows?.[0].n === 0, r);
// Phase 5: recurring task engine
r = await q(`select public.period_label_start(x)::text d from unnest(array['Nov-2026','Q3 FY 2026-27','H2 FY 2026-27','FY 2026-27','AY 2027-28','junk']) x`);
check("period label start dates", JSON.stringify(r.rows.map((x) => x.d)) === JSON.stringify(["2026-11-01","2026-10-01","2026-10-01","2026-04-01","2026-04-01",null]), r.rows);
await as(M, `insert into due_dates (compliance_type_id, period_label, period_start, period_end, due_date) values
  ('${G3B}','Dec-2026','2026-12-01','2026-12-31','2027-01-20'),
  ('${G3B}','Jan-2027','2027-01-01','2027-01-31','2027-02-20')`);
r = await as(M, `insert into clients (name) values ('Old client'),('Closed client') returning id`);
const [C4, C5] = r.rows.map((x) => x.id);
await as(M, `update clients set active=false where id='${C5}'`);
await as(M, `insert into client_compliances (client_id, compliance_type_id, assigned_to, start_period, end_period) values
  ('${C4}','${G3B}','${S2}','Apr-2026','Oct-2026'), ('${C5}','${G3B}','${S2}','Nov-2026', null)`);
const GEN = (preview) => `select client_id, title, assigned_to, due_date::text d, task_id from public.generate_recurring_tasks(${preview}, 30, '2026-12-25')`;
r = await as(S, GEN(true)); check("staff cannot generate tasks", !!r.error, r);
r = await as(O, GEN(true)); check("other firm's run sees none of ours", r.rows?.length === 0, r);
r = await as(M, GEN(true));
check("preview: only the missing task in the next 30 days", r.rows?.length === 1 && r.rows[0].client_id === C2 && r.rows[0].title === "GSTR-3B – Dec-2026 – 24AAAFS1234K1Z5" && r.rows[0].d === "2027-01-20" && r.rows[0].task_id === null, r);
r = await as(M, `select count(*)::int n from tasks where period_label='Dec-2026' and client_id='${C2}'`); check("preview saves nothing", r.rows?.[0].n === 0, r);
r = await as(M, GEN(false)); const GT = r.rows?.[0]?.task_id;
check("manager creates the task", r.rows?.length === 1 && !!GT && r.rows[0].assigned_to === S, r);
r = await as(S, `select source, status, priority, (select count(*)::int from task_documents d where d.task_id=t.id) docs from tasks t where id='${GT}'`);
check("generated task: recurring, Not started, checklist copied, visible to assignee", r.rows?.[0]?.source === "recurring" && r.rows[0].status === "not_started" && r.rows[0].docs === 4, r);
r = await as(M, GEN(false)); check("running again creates no duplicates", r.rows?.length === 0, r);
r = await as(P, `update tasks set is_deleted=true where id='${GT}' returning id`);
r = await as(M, GEN(false)); check("a deleted task is not created again", r.rows?.length === 0, r);
await db.exec(`reset role; select set_config('request.jwt.claim.sub','',false);`);
r = { rows: (await q(`select count(*)::int n from public.generate_recurring_tasks(false, 30, '2026-12-25')`)).rows };
check("daily job (no user) creates no duplicates", r.rows[0].n === 0, r);
r = { rows: (await q(`select count(*)::int n from public.generate_recurring_tasks(true, 30, '2027-01-25')`)).rows };
check("daily job sees next month's tasks for all firms", r.rows[0].n === 2, r);
r = await as(M, `select run_by, created_count from task_generation_runs order by at, created_count desc`);
check("runs logged (who, how many)", r.rows?.length === 4 && r.rows[0].run_by === M && r.rows[0].created_count === 1 && r.rows[3].run_by === null, r);
r = await as(S, `select count(*)::int n from task_generation_runs`); check("staff cannot read run log", r.rows?.[0].n === 0, r);
r = await as(M, `select public.recurring_task_candidates(null, '2026-12-25', 30)`); check("helper not callable directly", !!r.error, r);
const DD2 = (await as(M, `select id from due_dates where compliance_type_id='${G3B}' and period_label='Dec-2026'`)).rows[0].id;
r = await as(M, `select public.save_due_date('${DD2}','2027-01-20','2027-01-31','extension') n`); check("extension counts the open Dec task", r.rows?.[0]?.n === 1, r);
r = await as(M, `select due_date::text d from tasks where id='${T4}'`); check("extension moves open task", r.rows?.[0]?.d === "2027-01-31", r);
// Phase 6: dashboard counts match the task list rules, and RLS applies
{
  const D = "2027-01-25";
  await as(M, `update tasks set status='waiting_on_client', next_follow_up_on='2027-01-20' where id='${T4}'`);
  const SUM = `select public.dashboard_summary('${D}') s`;
  const listCount = async (uid, where) => (await as(uid, `select count(*)::int n from tasks where not is_deleted and ${where}`)).rows[0].n;
  const OPEN = `status in ('not_started','waiting_on_client','in_progress','ready_for_review')`;
  for (const [who, uid] of [["manager", M], ["staff", S]]) {
    const s = (await as(uid, SUM)).rows?.[0]?.s;
    const want = {
      overdue: await listCount(uid, `${OPEN} and due_date < '${D}'`),
      due_this_week: await listCount(uid, `${OPEN} and due_date between '${D}' and '2027-01-31'`),
      waiting_on_client: await listCount(uid, `status='waiting_on_client'`),
      ready_for_review: await listCount(uid, `status='ready_for_review'`),
      completed_this_month: await listCount(uid, `status='filed' and completed_on between '2027-01-01' and '${D}'`),
      follow_ups_today: await listCount(uid, `status='waiting_on_client' and next_follow_up_on <= '${D}'`),
    };
    check(`${who} dashboard counts match task list`, !!s && Object.entries(want).every(([k, v]) => s[k] === v), { s, want });
    const open = await listCount(uid, OPEN);
    check(`${who} workload adds up to open tasks`, s?.workload.reduce((a, w) => a + w.open, 0) === open, { s, open });
  }
  const ss = (await as(S, SUM)).rows[0].s;
  check("staff workload is own only", ss.workload.every((w) => w.user_id === S) && ss.follow_ups_today >= 1, ss);
  const ms = (await as(M, SUM)).rows[0].s;
  check("manager sees more than staff", ms.workload.length > 1, ms); if (process.env.SHOW) console.log(JSON.stringify(ms), JSON.stringify(ss));
  r = await as(O, SUM); check("other firm dashboard is empty", r.rows?.[0]?.s.overdue === 0 && r.rows[0].s.workload.length === 0, r);
  r = await as(S, `select public.dashboard_summary() s`); check("dashboard defaults to today", !!r.rows?.[0]?.s?.today, r);
}
// Phase 7: follow-ups, templates, automatic reminders
{
  r = await as(S, `select count(*)::int n from message_templates`); check("starting templates seeded, staff can read", r.rows?.[0].n === 4, r);
  r = await as(O, `select count(*)::int n from message_templates`); check("new firm gets its own templates", r.rows?.[0].n === 4, r);
  r = await as(S, `insert into message_templates (name, body) values ('x','y')`); check("staff cannot add template", !!r.error, r);
  r = await as(S, `update message_templates set body='z' returning id`); check("staff cannot edit template", r.rows?.length === 0, r);
  r = await as(M, `insert into message_templates (name, language, body) values ('Notice reply','gu','{client_name}') returning firm_id`);
  check("manager adds template", r.rows?.[0]?.firm_id === firmA, r);
  r = await as(M, `insert into message_templates (name, body) values ('notice REPLY','x')`); check("template names unique", !!r.error, r);
  await as(M, `update clients set email='client@example.com', active=true where id='${C}'`);
  const FU = (await as(M, `insert into tasks (client_id, title, assigned_to) values ('${C}','FU task','${S}') returning id`)).rows[0].id;
  const FU2 = (await as(M, `insert into tasks (client_id, title, assigned_to) values ('${C}','FU other','${S2}') returning id`)).rows[0].id;
  r = await as(S, `select public.log_follow_up('${FU}','whatsapp','Please send docs','+919825012345',null,'2027-02-01',true) st`);
  check("staff logs WhatsApp and moves task to Waiting on client", r.rows?.[0]?.st === "waiting_on_client", r);
  r = await as(S, `select status, next_follow_up_on::text n from tasks where id='${FU}'`);
  check("next follow-up date saved on task", r.rows?.[0]?.n === "2027-02-01", r);
  r = await as(S, `select channel, sent_by, sent_to, client_id from follow_ups where task_id='${FU}'`);
  check("follow-up logged with sender and number", r.rows?.length === 1 && r.rows[0].sent_by === S && r.rows[0].sent_to === "+919825012345" && r.rows[0].client_id === C, r);
  r = await as(S, `select public.log_follow_up('${FU}','call','Spoke','',  'Will send Monday','2027-02-05',false) st`);
  r = await as(S, `select next_follow_up_on::text n from tasks where id='${FU}'`); check("waiting task's next date moves", r.rows?.[0]?.n === "2027-02-05", r);
  r = await as(S, `select public.log_follow_up('${FU2}','email','x')`); check("staff cannot log on others' task", !!r.error, r);
  r = await as(S, `select count(*)::int n from follow_ups where task_id='${FU2}'`); check("nothing logged on others' task", r.rows?.[0].n === 0, r);
  r = await as(S, `select public.log_follow_up('${FU}','sms','x')`); check("unknown channel refused", !!r.error, r);
  r = await as(M, `select public.log_follow_up('${FU2}','email','Docs please','client@example.com')`); check("manager logs on any task", !r.error, r);
  r = await as(S, `select * from public.due_auto_reminders('2027-03-01')`); check("staff cannot run reminder list", !!r.error, r);
  r = await as(S, `update firms set auto_reminder_enabled=true returning id`); check("staff cannot turn on reminders", r.rows?.length === 0 || !!r.error, r);
  const due = async (d) => (await q(`select task_id, days from public.due_auto_reminders('${d}')`)).rows;
  let rows = await due("2027-12-01"); check("reminders off by default", rows.length === 0, rows);
  r = await as(P, `update firms set auto_reminder_enabled=true, auto_reminder_days=3 where id='${firmA}' returning id`); check("partner turns on reminders", r.rows?.length === 1, r);
  // last contact on FU is today (the logs above), so not yet due; far in the future it is.
  const today = (await q(`select (now() at time zone 'Asia/Kolkata')::date::text d`)).rows[0].d;
  rows = await due("2099-01-01"); check("no reminder when nothing is pending", !rows.some((x) => x.task_id === FU), rows);
  await as(S, `insert into task_documents (task_id, document_name) values ('${FU}','Bank statement')`);
  rows = await due(today); check("no reminder right after a follow-up", !rows.some((x) => x.task_id === FU), rows);
  rows = await due("2099-01-01"); check("reminder due after N quiet days", rows.some((x) => x.task_id === FU && x.days === 3), rows);
  check("only Waiting on client tasks get reminders", !rows.some((x) => x.task_id === FU2), rows);
  await as(M, `update clients set email=null where id='${C}'`);
  rows = await due("2099-01-01"); check("no reminder without client email", !rows.some((x) => x.task_id === FU), rows);
}
// Phase 8: in-app notices and the 8 AM email digest
{
  const N = (await as(M, `insert into tasks (client_id, title, assigned_to, reviewer_id) values ('${C}','Notice task','${S}','${M}') returning id`)).rows[0].id;
  r = await as(S, `select kind, task_id, actor_id, message from notifications where task_id='${N}'`);
  check("staff told when manager assigns a task", r.rows?.length === 1 && r.rows[0].kind === "assigned" && r.rows[0].actor_id === M && r.rows[0].message.includes("Notice task"), r);
  r = await as(S2, `select count(*)::int n from notifications where task_id='${N}'`); check("others don't see the notice", r.rows?.[0].n === 0, r);
  r = await as(M, `select count(*)::int n from notifications where task_id='${N}'`); check("manager doesn't see staff's notice", r.rows?.[0].n === 0, r);
  const own = (await as(S, `insert into tasks (client_id, title, assigned_to) values ('${C}','Own task','${S}') returning id`)).rows[0].id;
  r = await as(S, `select count(*)::int n from notifications where task_id='${own}'`); check("no notice for assigning yourself", r.rows?.[0].n === 0, r);
  await as(S, `update tasks set status='in_progress' where id='${N}'`);
  await as(S, `update tasks set status='ready_for_review' where id='${N}'`);
  r = await as(M, `select kind from notifications where task_id='${N}'`); check("reviewer told when ready for review", r.rows?.length === 1 && r.rows[0].kind === "review", r);
  await as(M, `update tasks set status='in_progress' where id='${N}'`);
  r = await as(S, `select kind from notifications where task_id='${N}' order by created_at`); check("staff told when sent back", r.rows?.some((x) => x.kind === "sent_back"), r);
  await as(M, `update tasks set assigned_to='${S2}' where id='${N}'`);
  r = await as(S2, `select kind from notifications where task_id='${N}'`); check("new assignee told on reassign", r.rows?.length === 1 && r.rows[0].kind === "assigned", r);
  r = await as(S, `insert into notifications (firm_id, user_id, kind, message) values ('${firmA}','${S}','assigned','x')`); check("users cannot write notices", !!r.error, r);
  r = await as(S, `update notifications set message='x' where user_id='${S}'`); check("users cannot change notice text", !!r.error, r);
  r = await as(S, `update notifications set read_at=now() where task_id='${N}' returning id`); check("staff marks own notice read", r.rows?.length >= 1, r);
  r = await as(S2, `update notifications set read_at=now() where user_id='${S}' returning id`); check("cannot mark others' notices", r.rows?.length === 0, r);
  await q(`select set_config('request.jwt.claim.sub','',false)`);
  const sys = (await q(`insert into tasks (firm_id, client_id, title, assigned_to, source) values ('${firmA}','${C}','System task','${S}','recurring') returning id`)).rows[0].id;
  r = await q(`select count(*)::int n from notifications where task_id='${sys}'`); check("daily job's tasks make no notices", r.rows[0].n === 0, r);
  // morning digest
  r = await as(P, `select public.morning_digest('${firmA}')`); check("users cannot run morning digest", !!r.error, r);
  const dg = (await q(`select public.morning_digest('${firmA}', '2027-01-25') d`)).rows[0].d;
  const want = (await q(`select count(*)::int n from tasks where firm_id='${firmA}' and not is_deleted and status in ('not_started','waiting_on_client','in_progress','ready_for_review') and due_date <= '2027-02-01'`)).rows[0].n;
  check("digest lists open tasks due within 7 days or overdue", dg.tasks.length === want && want > 0, { n: dg.tasks.length, want });
  const sum = (await as(M, `select public.dashboard_summary('2027-01-25') s`)).rows[0].s;
  check("digest counts match the dashboard", ["overdue", "due_this_week", "waiting_on_client", "ready_for_review", "completed_this_month", "follow_ups_today"].every((k) => dg.counts[k] === sum[k]), { c: dg.counts, sum });
  check("digest lists active users with email", dg.users.length === 4 && dg.users.every((u) => u.email), dg.users);
  const dgB = (await q(`select public.morning_digest((select id from firms where name='Firm B'), '2027-01-25') d`)).rows[0].d;
  check("digest is per firm", dgB.tasks.length === 0 && dgB.users.length === 1, dgB);
  await q(`insert into morning_email_log (firm_id, user_id, kind, sent_for) values ('${firmA}','${S}','staff','2027-01-25')`);
  r = await q(`insert into morning_email_log (firm_id, user_id, kind, sent_for) values ('${firmA}','${S}','staff','2027-01-25') on conflict do nothing returning id`);
  check("one morning email per person per day", r.rows.length === 0, r);
  r = await as(S, `select count(*)::int n from morning_email_log`); check("staff cannot read email log", r.rows?.[0].n === 0, r);
  r = await as(P, `select count(*)::int n from morning_email_log`); check("partner reads email log", r.rows?.[0].n === 1, r);
}
// ---------- Editable role permissions (0013) ----------
{
  const perms = async (u) => (await as(u, `select public.my_permissions() p`)).rows?.[0]?.p ?? [];
  check("staff starts with no extra permissions", (await perms(S)).length === 0, await perms(S));
  const mp = await perms(M);
  check("manager starts with old rights", mp.length === 9 && !mp.includes("clients_archive") && !mp.includes("tasks_archive"), mp);
  check("partner has everything", (await perms(P)).length === 11);
  r = await as(M, `select public.set_role_permission('staff','clients_edit',true)`); check("manager cannot change permissions", !!r.error, r);
  r = await as(S, `insert into role_permissions (role, permission, allowed) values ('staff','tasks_all',true)`); check("staff cannot write permissions", !!r.error, r);
  r = await as(P, `insert into role_permissions (role, permission, allowed) values ('partner','tasks_all',false)`); check("partner role cannot be limited", !!r.error, r);
  r = await as(P, `select public.set_role_permission('staff','nonsense',true)`); check("unknown permission refused", !!r.error, r);

  r = await as(P, `select public.set_role_permission('staff','clients_edit',true)`); check("partner sets a tick", !r.error, r);
  r = await as(S, `insert into clients (name) values ('Staff client') returning id`); check("ticked staff adds client", r.rows?.length === 1, r);
  const SC = r.rows?.[0]?.id;
  await as(P, `select public.set_role_permission('staff','clients_edit',false)`);
  r = await as(S, `update clients set name='x' where id='${SC}' returning id`); check("unticked staff cannot edit client", !r.rows?.length, r);
  r = await as(O, `select count(*)::int n from role_permissions`); check("other firm cannot see our ticks", r.rows?.[0].n === 0, r);

  await as(P, `select public.set_role_permission('manager','clients_archive',true)`);
  await as(P, `select public.set_role_permission('manager','clients_edit',false)`);
  r = await as(M, `update clients set is_deleted=true where id='${SC}' returning id`); check("manager with archive tick archives client", r.rows?.length === 1, r);
  r = await as(M, `update clients set name='renamed' where id='${SC}'`); check("archive tick alone cannot edit client", !!r.error, r);
  await as(P, `select public.set_role_permission('manager','clients_archive',false)`);
  await as(P, `select public.set_role_permission('manager','clients_edit',true)`);
  r = await as(M, `update clients set is_deleted=false where id='${SC}'`); check("manager without tick cannot unarchive", !!r.error, r);

  const allTasks = (await as(P, `select count(*)::int n from tasks`)).rows[0].n;
  await as(P, `select public.set_role_permission('staff','tasks_all',true)`);
  r = await as(S, `select count(*)::int n from tasks`); check("staff with tasks_all sees all tasks", r.rows?.[0].n === allTasks, r);
  await as(P, `select public.set_role_permission('staff','tasks_all',false)`);
  r = await as(S, `select count(*)::int n from tasks`); check("staff without tasks_all sees fewer", r.rows?.[0].n < allTasks, r);

  r = await as(S, `insert into tasks (title, assigned_to) values ('perm test','${S}') returning id`); const PT = r.rows[0].id;
  await as(S, `update tasks set status='in_progress' where id='${PT}'`);
  await as(S, `update tasks set status='ready_for_review' where id='${PT}'`);
  r = await as(S, `update tasks set status='filed' where id='${PT}'`); check("staff cannot file by default", !!r.error, r);
  await as(P, `select public.set_role_permission('staff','tasks_close',true)`);
  r = await as(S, `update tasks set status='filed' where id='${PT}' returning status`); check("staff with tasks_close files", r.rows?.[0]?.status === "filed", r);
  await as(P, `select public.set_role_permission('staff','tasks_close',false)`);
  await as(P, `select public.set_role_permission('manager','tasks_close',false)`);
  r = await as(M, `update tasks set status='in_progress' where id='${PT}'`); check("manager without tasks_close cannot reopen", !!r.error, r);
  await as(P, `select public.set_role_permission('manager','tasks_close',true)`);

  r = await as(S, `update tasks set assigned_to='${S2}' where id='${PT}'`); check("staff cannot reassign by default", !!r.error, r);
  await as(P, `select public.set_role_permission('staff','tasks_assign',true)`);
  check("tasks_assign needs tasks_all", !(await perms(S)).includes("tasks_assign"));
  await as(P, `select public.set_role_permission('staff','tasks_all',true)`);
  r = await as(S, `update tasks set assigned_to='${S2}' where id='${PT}'`); r = await as(S2, `select id from tasks where id='${PT}'`); check("staff with tasks_assign reassigns", r.rows?.length === 1, r);
  await as(P, `select public.set_role_permission('staff','tasks_assign',false)`);
  await as(P, `select public.set_role_permission('staff','tasks_all',false)`);

  r = await as(S, `select public.save_due_date('${DD2}', '2027-01-22', null, null)`); check("staff cannot edit calendar by default", !!r.error, r);
  await as(P, `select public.set_role_permission('staff','compliance_setup',true)`);
  r = await as(S, `select public.save_due_date('${DD2}', '2027-01-23', null, 'perm test') n`);
  check("staff with compliance_setup edits calendar, moving others' recurring tasks", !r.error, r);
  await as(P, `select public.set_role_permission('staff','compliance_setup',false)`);
  r = await as(S, `select * from public.generate_recurring_tasks(true)`); check("staff cannot generate by default", !!r.error, r);
  check("ticks back to start", (await perms(S)).length === 0 && (await perms(M)).length === 9);
}
// Lifecycle (0014): stage time, reviewer safety net, partner/manager files own work
{
  const L = (await as(S, `insert into tasks (client_id, title, assigned_to) values ('${C}','Lifecycle task','${S}') returning id, status_changed_at`)).rows[0];
  check("new task has a stage time", !!L.status_changed_at, L);
  await db.exec(`set session_replication_role = replica; update tasks set status_changed_at = now() - interval '9 days' where id='${L.id}'; set session_replication_role = origin;`);
  r = await as(S, `update tasks set remarks='x' where id='${L.id}' returning (now() - status_changed_at) > interval '8 days' old`); check("other edits keep the stage time", r.rows?.[0]?.old === true, r);
  r = await as(S, `update tasks set status_changed_at = now() - interval '30 days' where id='${L.id}' returning (now() - status_changed_at) < interval '10 days' kept`); check("stage time cannot be faked", r.rows?.[0]?.kept === true, r);
  r = await as(S, `update tasks set status='in_progress' where id='${L.id}' returning (now() - status_changed_at) < interval '1 minute' fresh`); check("status change resets stage time", r.rows?.[0]?.fresh === true, r);
  r = await as(S, `update tasks set status='ready_for_review' where id='${L.id}' returning reviewer_id`); check("review with no reviewer goes to the partner", r.rows?.[0]?.reviewer_id === P, r);
  r = await as(P, `select kind from notifications where task_id='${L.id}'`); check("partner told about the review", r.rows?.some((x) => x.kind === "review"), r);
  const L2 = (await as(S, `insert into tasks (client_id, title, assigned_to) values ('${C}','Own filing','${S}') returning id`)).rows[0].id;
  await as(S, `update tasks set status='in_progress' where id='${L2}'`);
  r = await as(S, `update tasks set status='filed' where id='${L2}'`); check("staff cannot file from In progress", !!r.error, r);
  r = await as(M, `update tasks set status='filed' where id='${L2}' returning status`); check("manager files own work from In progress", r.rows?.[0]?.status === "filed", r);
  r = await as(M, `update tasks set status='filed' where id='${(await as(M, `insert into tasks (client_id, title) values ('${C}','Fresh') returning id`)).rows[0].id}'`); check("cannot file from Not started", !!r.error, r);
}
// Fuller history (0015): title, priority, remarks, reviewer, ARN and filing-date corrections
{
  const H = (await as(M, `insert into tasks (client_id, title, assigned_to) values ('${C}','History task','${S}') returning id`)).rows[0].id;
  await as(M, `update tasks set title='History task 2', priority='high', remarks='Check ITC', reviewer_id='${P}' where id='${H}'`);
  r = await as(M, `select action, old_value, new_value, user_id from task_activity where task_id='${H}' and action <> 'created' order by action`);
  const acts = Object.fromEntries((r.rows ?? []).map((x) => [x.action, x]));
  check("title change recorded", acts.title_change?.old_value === "History task" && acts.title_change?.new_value === "History task 2" && acts.title_change?.user_id === M, r);
  check("priority change recorded", acts.priority_change?.new_value === "high", r);
  check("remarks change recorded", acts.remarks_change?.old_value === null && acts.remarks_change?.new_value === "Check ITC", r);
  check("reviewer change recorded", acts.reviewer_change?.new_value === P, r);
  r = await as(M, `update tasks set remarks='x' where id='${H}' returning id`);
  r = await as(M, `select count(*)::int n from task_activity where task_id='${H}' and action='title_change'`); check("unchanged fields not logged again", r.rows?.[0].n === 1, r);
  r = await as(M, `select action, old_value, new_value from task_activity where task_id='${filedT}' and action in ('ack_change','filed_on_change') order by action`);
  check("ARN and filing-date corrections recorded", r.rows?.length === 2 && r.rows[0].new_value === "AA2411260099999" && r.rows[1].new_value === "2026-11-18", r);
  r = await as(M, `select count(*)::int n from task_activity where task_id='${filedT}' and action='ack_change' and old_value is null`); check("filing itself not logged as ARN correction", r.rows?.[0].n === 0, r);
}
// Clients with more than one GSTIN (0016)
{
  const G24 = "24AAAFS1234K1Z5", G07 = "07AAAFS1234K1Z9", G27 = "27AAAFS1234K1Z1", G33 = "33AAAFS1234K1Z2";
  const info = JSON.stringify({ [G24]: { label: "Ahmedabad", scheme: "qrmp" }, [G07]: { label: "Delhi branch", scheme: "qrmp" }, [G27]: { scheme: "monthly", label: "  " }, "99XXXXX0000X1Z1": { label: "gone" }, [G33]: { scheme: "weekly" } });
  r = await as(M, `insert into clients (name, gstins, gstin_info) values ('Multi GST', '{${G24},${G07},${G27}}', '${info}') returning id, gstin_info`);
  const X = r.rows[0].id;
  check("GSTIN details kept only for the client's GSTINs", JSON.stringify(Object.keys(r.rows[0].gstin_info).sort()) === JSON.stringify([G07, G24, G27].sort()) && r.rows[0].gstin_info[G27].label === undefined && r.rows[0].gstin_info[G24].label === "Ahmedabad", r);
  const Q = (await as(M, `select id from compliance_types where code='GSTR3BQ'`)).rows[0].id;
  const ITR = (await as(M, `select id from compliance_types where code='ITR'`)).rows[0].id;
  await as(M, `insert into client_compliances (client_id, compliance_type_id, assigned_to, start_period) values ('${X}','${Q}','${S}','Q1 FY 2026-27'), ('${X}','${G3B}','${S}','Apr-2026'), ('${X}','${ITR}','${S}','AY 2026-27')`);
  r = await as(M, `select t.code, cc.gstins from client_compliances cc join compliance_types t on t.id=cc.compliance_type_id where client_id='${X}' order by t.code`);
  const map = Object.fromEntries((r.rows ?? []).map((x) => [x.code, x.gstins]));
  check("QRMP return mapped to QRMP GSTINs only", JSON.stringify(map.GSTR3BQ) === JSON.stringify([G24, G07]), r);
  check("monthly return mapped to the monthly GSTIN", JSON.stringify(map.GSTR3B) === JSON.stringify([G27]), r);
  check("non-GST mapping has no GSTINs", JSON.stringify(map.ITR) === "[]", r);
  await as(M, `insert into due_dates (compliance_type_id, period_label, period_start, period_end, due_date) values ('${Q}','Q3 FY 2026-27','2026-10-01','2026-12-31','2027-01-22')`);
  const QGEN = (preview) => `select title, due_date::text d from public.generate_recurring_tasks(${preview}, 30, '2027-01-05') where client_id='${X}' and compliance_type_id='${Q}' order by d`;
  r = await as(M, QGEN(true));
  check("one task per GSTIN, 24th outside the 22nd states", r.rows?.length === 2 && r.rows[0].title === "GSTR-3B – Q3 FY 2026-27 – Ahmedabad" && r.rows[0].d === "2027-01-22" && r.rows[1].title === "GSTR-3B – Q3 FY 2026-27 – Delhi branch" && r.rows[1].d === "2027-01-24", r);
  r = await as(M, QGEN(false)); check("both GSTIN tasks created", r.rows?.length === 2, r);
  r = await as(M, QGEN(false)); check("no duplicates per GSTIN", r.rows?.length === 0, r);
  r = await as(M, `select gstin from tasks where client_id='${X}' and compliance_type_id='${Q}' order by gstin`); check("tasks carry their GSTIN", JSON.stringify(r.rows?.map((x) => x.gstin)) === JSON.stringify([G07, G24]), r);
  const QD = (await as(M, `select id from due_dates where compliance_type_id='${Q}' and period_label='Q3 FY 2026-27'`)).rows[0].id;
  r = await as(M, `select public.save_due_date('${QD}','2027-01-22','2027-01-31','extension') n`); check("extension counts both GSTIN tasks", r.rows?.[0]?.n === 2, r);
  r = await as(M, `select gstin, due_date::text d from tasks where client_id='${X}' and compliance_type_id='${Q}' order by gstin`);
  check("extension keeps the 2-day gap for 24th states", r.rows?.[0]?.d === "2027-02-02" && r.rows?.[1]?.d === "2027-01-31", r);
  await as(M, `update clients set gstins='{${G24},${G27},${G33}}', gstin_info='${JSON.stringify({ [G24]: { scheme: "qrmp" }, [G27]: { scheme: "monthly" }, [G33]: { scheme: "qrmp" } })}' where id='${X}'`);
  r = await as(M, `select t.code, cc.gstins from client_compliances cc join compliance_types t on t.id=cc.compliance_type_id where client_id='${X}' order by t.code`);
  const map2 = Object.fromEntries((r.rows ?? []).map((x) => [x.code, x.gstins]));
  check("new GSTIN joins the fitting mapping, removed one leaves", JSON.stringify(map2.GSTR3BQ) === JSON.stringify([G24, G33]) && JSON.stringify(map2.GSTR3B) === JSON.stringify([G27]), r);
  r = await as(M, `insert into tasks (client_id, compliance_type_id, period_label, title, gstin) values ('${X}','${G3B}','Feb-2027','x','29AAAFS1234K1Z3')`); check("GSTIN of another client refused", !!r.error, r);
  r = await as(M, `insert into tasks (client_id, compliance_type_id, period_label, title, gstin) values ('${X}','${ITR}','AY 2027-28','x','${G24}')`); check("GSTIN on a non-GST task refused", !!r.error, r);
  r = await as(M, `insert into tasks (client_id, compliance_type_id, period_label, title) values ('${X}','${G3B}','Feb-2027','x') returning gstin`); check("GST task without GSTIN gets the first one", r.rows?.[0]?.gstin === G24, r);
  r = await as(M, `insert into tasks (client_id, compliance_type_id, period_label, title, gstin) values ('${X}','${G3B}','Feb-2027','x','${G27}') returning id`); check("same period, other GSTIN allowed", r.rows?.length === 1, r);
  r = await as(M, `insert into tasks (client_id, compliance_type_id, period_label, title, gstin) values ('${X}','${G3B}','Feb-2027','x','${G27}')`); check("same period and GSTIN refused", !!r.error, r);
}
// Composition scheme (0023)
{
  const G1 = "24AAAFS1234K1Z5", G2 = "27AAAFS1234K1Z1";
  const T = Object.fromEntries((await q(`select code, id, requires_ack from compliance_types where firm_id='${firmA}'`)).rows.map((x) => [x.code, x]));
  check("CMP-08 and GSTR-4 seeded, ARN needed", T.CMP08?.requires_ack === true && T.GSTR4?.requires_ack === true, T.CMP08);
  await q(`select public.seed_composition_types('${firmA}')`);
  r = (await q(`select count(*)::int n from compliance_types where firm_id='${firmA}' and code in ('CMP08','GSTR4')`)).rows; check("seeding again adds nothing", r[0].n === 2, r);
  const mk = async (name, info, codes) => {
    const gs = Object.keys(info);
    const c = (await as(M, `insert into clients (name, gstins, gstin_info) values ('${name}', '{${gs}}', '${JSON.stringify(info)}') returning id, gstin_info`)).rows[0];
    for (const k of codes) await as(M, `insert into client_compliances (client_id, compliance_type_id) values ('${c.id}','${T[k].id}')`);
    return c;
  };
  const maps = async (id) => Object.fromEntries((await q(`select t.code, cc.gstins, cc.active from client_compliances cc join compliance_types t on t.id=cc.compliance_type_id where client_id='${id}'`)).rows.map((x) => [x.code, x]));
  const X = await mk("Mixed schemes", { [G1]: { scheme: "composition" }, [G2]: { scheme: "qrmp" } }, ["CMP08", "GSTR4", "GSTR3B", "GSTR9"]);
  check("composition scheme kept", X.gstin_info[G1].scheme === "composition", X);
  let m = await maps(X.id);
  check("composition returns go to the composition GSTIN", m.CMP08.gstins.join() === G1 && m.GSTR4.gstins.join() === G1, m);
  check("regular returns never go to the composition GSTIN", m.GSTR3B.gstins.join() === G2 && m.GSTR9.gstins.join() === G2, m);
  await as(M, `insert into due_dates (compliance_type_id, period_label, period_start, period_end, due_date) values ('${T.CMP08.id}','Q3 FY 2026-27','2026-10-01','2026-12-31','2027-01-18')`);
  r = await as(M, `select title, due_date::text d from public.generate_recurring_tasks(false, 30, '2026-12-31') where client_id='${X.id}' and compliance_type_id='${T.CMP08.id}'`);
  check("one CMP-08 task, due on the 18th", r.rows?.length === 1 && r.rows[0].d === "2027-01-18" && r.rows[0].title.startsWith("CMP-08 – Q3 FY 2026-27"), r);
  const Y = await mk("Plain GSTIN", { [G1]: {} }, ["GSTR3B"]);
  m = await maps(Y.id); check("GSTIN with no scheme still gets the regular return", m.GSTR3B.gstins.join() === G1, m);
  // Mapped before the GSTIN was known, which turns out to be composition
  const Z = (await as(M, `insert into clients (name) values ('Later composition') returning id`)).rows[0].id;
  for (const k of ["GSTR3B", "CMP08"]) await as(M, `insert into client_compliances (client_id, compliance_type_id) values ('${Z}','${T[k].id}')`);
  await as(M, `update clients set gstins='{${G1}}', gstin_info='{"${G1}":{"scheme":"composition"}}' where id='${Z}'`);
  m = await maps(Z); check("regular return switched off, CMP-08 kept", m.GSTR3B.active === false && m.CMP08.active === true && m.CMP08.gstins.join() === G1, m);
}
// client tags
{
  r = await as(M, `insert into clients (name, tags) values ('Tag A', '{" ITR  only ","Family returns","itr only",""}') returning id, tags, search_text`);
  const TA = r.rows?.[0]?.id;
  check("tags tidied, repeats and blanks dropped", JSON.stringify(r.rows?.[0]?.tags) === JSON.stringify(["ITR only", "Family returns"]), r);
  check("search finds tags", /family returns/.test(r.rows?.[0]?.search_text ?? ""), r);
  r = await as(M, `insert into clients (name) values ('Tag B') returning id`); const TB = r.rows[0].id;
  r = await as(M, `insert into clients (name, tags) values ('Too many', '{a,b,c,d,e,f,g,h,i,j,k}')`); check("at most 10 tags", /at most 10 tags/.test(r.error ?? ""), r);
  r = await as(M, `select public.set_client_tag(array['${TA}','${TB}']::uuid[], 'ITR only', true) n`); check("bulk add skips clients that have it", r.rows?.[0]?.n === 1, r);
  r = await as(S, `select public.set_client_tag(array['${TA}','${TB}']::uuid[], 'NRI', true) n`); check("staff cannot tag clients", r.rows?.[0]?.n === 0 || !!r.error, r);
  r = await as(S, `select tag, clients from public.client_tags() where tag='ITR only'`); check("firm tags with counts", r.rows?.[0]?.clients === 2, r);
  r = await as(O, `select count(*)::int n from public.client_tags()`); check("other firm sees no tags", r.rows?.[0]?.n === 0, r);
  r = await as(M, `select count(*)::int n from clients where tags @> '{"ITR only"}'`); check("filter by tag", r.rows?.[0]?.n === 2, r);
  r = await as(M, `select public.set_client_tag(array['${TA}','${TB}']::uuid[], 'itr ONLY', false) n`); check("bulk remove ignores capitals", r.rows?.[0]?.n === 2, r);
  r = await as(M, `select tags from clients where id='${TA}'`); check("other tags kept", JSON.stringify(r.rows?.[0]?.tags) === JSON.stringify(["Family returns"]), r);
}
// tag list (Settings > Client tags)
{
  r = await as(M, `select tag, clients from public.client_tags() order by tag`);
  check("list holds tags already on clients", JSON.stringify(r.rows?.map((x) => x.tag)) === JSON.stringify(["Family returns", "ITR only"]), r);
  r = await as(M, `insert into client_tag_list (name) values ('NRI') returning firm_id`); check("manager adds a tag, firm filled", r.rows?.[0]?.firm_id === firmA, r);
  r = await as(M, `insert into client_tag_list (name) values ('nri')`); check("no duplicate tag names", !!r.error, r);
  r = await as(S, `insert into client_tag_list (name) values ('Staff tag')`); check("staff cannot add tags", !!r.error, r);
  r = await as(O, `select count(*)::int n from client_tag_list`); check("other firm sees no tag list", r.rows?.[0]?.n === 0, r);
  r = await as(M, `insert into clients (name, tags) values ('Tag C', '{"From Excel"}') returning id`);
  r = await as(M, `select clients from public.client_tags() where tag='From Excel'`); check("new tag on a client joins the list", r.rows?.[0]?.clients === 1, r);
  r = await as(M, `select clients from public.client_tags() where tag='NRI'`); check("tag with no clients listed with 0", r.rows?.[0]?.clients === 0, r);
  const FR = (await as(M, `select id from client_tag_list where name='Family returns'`)).rows[0].id;
  r = await as(S, `select public.rename_client_tag('${FR}', 'X')`); check("staff cannot rename tags", !!r.error, r);
  r = await as(M, `select public.rename_client_tag('${FR}', 'Shah family') n`); check("rename changes clients", r.rows?.[0]?.n === 1, r);
  r = await as(M, `select count(*)::int n from clients where tags @> '{"Shah family"}'`); check("client carries renamed tag", r.rows?.[0]?.n === 1, r);
  r = await as(M, `select public.remove_client_tag('${FR}') n`); check("remove takes tag off clients", r.rows?.[0]?.n === 1, r);
  r = await as(M, `select count(*)::int n from public.client_tags() where tag='Shah family'`); check("removed tag gone from list", r.rows?.[0]?.n === 0, r);
}
// one-request page data (0019_page_data.sql)
{
  r = await as(S, `select public.app_context() c`);
  let c = r.rows?.[0]?.c;
  check("app_context gives the person", c?.user?.id === S && c.user.role === "staff" && c.firm_name === "Firm A", r);
  check("app_context permissions match my_permissions", JSON.stringify(c?.perms) === JSON.stringify((await as(S, `select public.my_permissions() p`)).rows[0].p), c);
  const unread = (await as(S, `select count(*)::int n from notifications where not is_deleted and read_at is null`)).rows[0].n;
  check("app_context unread count is own notices", c?.unread === unread, { c, unread });
  r = await as(P, `select public.app_context() c`); check("partner context", r.rows?.[0]?.c?.user?.role === "partner", r);
  r = await as(O, `select public.app_context() c`); check("other firm context", r.rows?.[0]?.c?.firm_name === "Firm B", r);
  r = await as('55555555-5555-5555-5555-555555555555', `select public.app_context() c`); check("no context for unknown login", r.rows?.[0]?.c === null, r);

  r = await as(M, `select public.page_lists(true, true, true, true, true) l`);
  const l = r.rows?.[0]?.l;
  const n = async (sql) => (await as(M, sql)).rows[0].n;
  check("page_lists users", l?.users?.length === await n(`select count(*)::int n from users where not is_deleted`), l?.users);
  check("page_lists staff has email", l?.staff?.length === l?.users?.length && !!l?.staff?.[0]?.email, l?.staff);
  check("page_lists active clients", l?.clients?.length === await n(`select count(*)::int n from clients where not is_deleted and active`), l?.clients?.length);
  check("page_lists tags", l?.tags?.length === await n(`select count(*)::int n from public.client_tags()`), l?.tags);
  check("page_lists types A to Z", l?.types?.length === await n(`select count(*)::int n from compliance_types where not is_deleted`), l?.types?.length);
  r = await as(M, `select public.page_lists(true) l`); check("page_lists only what is asked", r.rows?.[0]?.l?.clients === null && Array.isArray(r.rows?.[0]?.l?.users), r);
  r = await as(O, `select public.page_lists(true, true, true, true) l`); check("page_lists other firm isolated", r.rows?.[0]?.l?.clients?.length === 0 && r.rows[0].l.users.length === 1, r);

  const months = JSON.stringify(["Apr-2026","May-2026","Jun-2026","Jul-2026","Aug-2026","Sep-2026","Oct-2026","Nov-2026","Dec-2026","Jan-2027","Feb-2027","Mar-2027"]);
  const stuck = JSON.stringify({ not_started: "2099-01-01T00:00:00Z", in_progress: "2099-01-01T00:00:00Z", waiting_on_client: "2099-01-01T00:00:00Z", ready_for_review: "2099-01-01T00:00:00Z" });
  const DASH = (ct) => `select public.dashboard_data('2026-12-19', ${ct}, '{"monthly": ${months}}'::jsonb, '${stuck}'::jsonb) d`;
  r = await as(M, DASH("null")); let d = r.rows?.[0]?.d;
  check("dashboard grid defaults to GSTR-3B", d?.ct === G3B, r);
  check("dashboard summary included", JSON.stringify(d?.summary) === JSON.stringify((await as(M, `select public.dashboard_summary('2026-12-19') s`)).rows[0].s), d?.summary);
  const open = await n(`select count(*)::int n from tasks where not is_deleted and status in ('not_started','waiting_on_client','in_progress','ready_for_review')`);
  check("dashboard stuck counts every open task with far cut-offs", d?.stuck?.count === open && d.stuck.rows.length === Math.min(8, open), d?.stuck);
  check("dashboard capacity for managers", d?.capacity?.length === open, d?.capacity?.length);
  check("dashboard grid tasks are GSTR-3B of the year", d?.grid_tasks?.length === await n(`select count(*)::int n from tasks where not is_deleted and compliance_type_id='${G3B}' and period_label = any(array(select jsonb_array_elements_text('${months}'::jsonb)))`), d?.grid_tasks?.length);
  check("dashboard mappings for managers", d?.grid_mappings?.length === await n(`select count(*)::int n from client_compliances where compliance_type_id='${G3B}' and not is_deleted and active`), d?.grid_mappings?.length);
  const review = await n(`select count(*)::int n from tasks where not is_deleted and status='ready_for_review' and (reviewer_id='${M}' or reviewer_id is null)`);
  check("dashboard review list is mine or no reviewer", d?.review?.count === review, d?.review);
  r = await as(M, DASH(`'${CT}'`)); check("dashboard grid picks the chosen compliance", r.rows?.[0]?.d?.ct === CT, r.rows?.[0]?.d?.ct);
  r = await as(M, DASH(`'00000000-0000-0000-0000-000000000000'`)); check("unknown compliance falls back to GSTR-3B", r.rows?.[0]?.d?.ct === G3B, r);
  r = await as(S, DASH("null")); d = r.rows?.[0]?.d;
  const mine = (await as(S, `select count(*)::int n from tasks where not is_deleted and status in ('not_started','waiting_on_client','in_progress','ready_for_review')`)).rows[0].n;
  check("staff dashboard: no capacity or mappings", d?.capacity === null && d?.grid_mappings?.length === 0, d);
  check("staff dashboard: only own stuck tasks", d?.stuck?.count === mine, { got: d?.stuck?.count, mine });
  r = await as(O, DASH("null")); check("other firm dashboard empty", r.rows?.[0]?.d?.stuck?.count === 0 && r.rows[0].d.follow_ups.length === 0, r);
}
// Fixes before go-live (0020)
{
  const G3B = (await q(`select id from compliance_types where code='GSTR3B' and firm_id='${firmA}'`)).rows[0].id;
  const Q3B = (await q(`select id from compliance_types where code='GSTR3BQ' and firm_id='${firmA}'`)).rows[0].id;
  await q(`insert into due_dates (firm_id, compliance_type_id, period_label, period_start, period_end, due_date) values
    ('${firmA}','${G3B}','May-2031','2031-05-01','2031-05-31','2031-06-20'),
    ('${firmA}','${Q3B}','Q1 FY 2031-32','2031-04-01','2031-06-30','2031-07-22')`);
  const run = async (day) => (await as(M, `select * from public.generate_recurring_tasks(false, 30, '${day}')`));
  const tasksOf = async (id) => (await q(`select gstin, title, due_date::text d, status from tasks where client_id='${id}' order by due_date, gstin`)).rows;
  const A = "24AAAFS1234K1Z5", B = "24AAAFS1284K1ZX", K = "27AAAFS1234K1Z1";

  check("one wrong character is a correction", (await q(`select public.gstin_is_correction('${A}','${B}') c`)).rows[0].c === true);
  check("another state is not a correction", (await q(`select public.gstin_is_correction('${A}','${K}') c`)).rows[0].c === false);

  // GSTIN added after the task was made, then corrected
  let id = (await as(M, `insert into clients (name) values ('GSTIN later') returning id`)).rows[0].id;
  await as(M, `insert into client_compliances (client_id, compliance_type_id) values ('${id}','${G3B}')`);
  await run("2031-06-01");
  let t = await tasksOf(id); check("task made without a GSTIN", t.length === 1 && t[0].gstin === null, t);
  r = await as(M, `update clients set gstins='{${A}}' where id='${id}' returning id`); check("GSTIN added", r.rows?.length === 1, r);
  await run("2031-06-01");
  t = await tasksOf(id); check("adding a GSTIN makes no second task", t.length === 1 && t[0].gstin === A, t);
  await as(M, `update tasks set status='in_progress' where client_id='${id}'`);
  await as(M, `update tasks set status='filed', acknowledgement_no='AA1' where client_id='${id}'`);
  await as(M, `update clients set gstins='{${B}}' where id='${id}'`);
  await run("2031-06-01");
  t = await tasksOf(id); check("correcting a GSTIN makes no second task, filed one follows", t.length === 1 && t[0].gstin === B && t[0].status === "filed", t);
  r = (await q(`select gstins, active from client_compliances where client_id='${id}'`)).rows[0]; check("mapping follows the correction", r.gstins.length === 1 && r.gstins[0] === B && r.active, r);
  await as(M, `update clients set gstins='{}' where id='${id}'`);
  await run("2031-06-01");
  t = await tasksOf(id); check("clearing the GSTIN makes no second task", t.length === 1, t);

  // Two GSTINs: the QRMP one is removed
  id = (await as(M, `insert into clients (name, gstins, gstin_info) values ('QRMP leaves','{${A},${K}}','{"${A}":{"scheme":"monthly"},"${K}":{"scheme":"qrmp"}}') returning id`)).rows[0].id;
  await as(M, `insert into client_compliances (client_id, compliance_type_id) values ('${id}','${G3B}'), ('${id}','${Q3B}')`);
  await as(M, `update clients set gstins='{${A}}' where id='${id}'`);
  r = Object.fromEntries((await q(`select t.code, cc.active from client_compliances cc join compliance_types t on t.id=cc.compliance_type_id where client_id='${id}'`)).rows.map((x) => [x.code, x.active]));
  check("removing the only QRMP GSTIN switches off the QRMP return only", r.GSTR3BQ === false && r.GSTR3B === true, r);
  await run("2031-07-01");
  t = await tasksOf(id); check("no QRMP task for the monthly GSTIN", t.length === 0, t);

  // A GSTIN of a 24th state added later moves the open QRMP task's date
  id = (await as(M, `insert into clients (name) values ('Delhi later') returning id`)).rows[0].id;
  await as(M, `insert into client_compliances (client_id, compliance_type_id) values ('${id}','${Q3B}')`);
  await run("2031-07-01");
  await as(M, `update clients set gstins='{07AAAFS1234K1Z3}' where id='${id}'`);
  t = await tasksOf(id); check("due date follows the state of the new GSTIN", t.length === 1 && t[0].d === "2031-07-24", t);

  // A person who has left
  await q(`update users set active=false where id='${S2}'`);
  const mk = async (name, staff) => {
    const c = (await as(M, `insert into clients (name, default_staff_id) values ('${name}', ${staff}) returning id`)).rows[0].id;
    await q(`insert into client_compliances (firm_id, client_id, compliance_type_id, assigned_to) values ('${firmA}','${c}','${G3B}','${S2}')`);
    return c;
  };
  const c1 = await mk("Left, has default", `'${S}'`), c2 = await mk("Left, no default", "null");
  await run("2031-06-01");
  check("task of a person who left goes to the default staff", (await q(`select assigned_to a from tasks where client_id='${c1}'`)).rows[0]?.a === S);
  r = (await q(`select assigned_to a from tasks where client_id='${c2}'`)).rows; check("else it is unassigned", r.length === 1 && r[0].a === null, r);
  await q(`update users set active=true where id='${S2}'`);

  // Automatic reminders only while a document is pending
  await q(`update firms set auto_reminder_enabled=true, auto_reminder_days=3 where id='${firmA}'`);
  await q(`update clients set email='c@x.com' where id='${c1}'`);
  const tk = (await q(`select id from tasks where client_id='${c1}'`)).rows[0].id;
  await q(`update tasks set status='waiting_on_client', next_follow_up_on='2031-06-05' where id='${tk}'`);
  const due = async () => (await q(`select task_id from public.due_auto_reminders('2031-06-20') where task_id='${tk}'`)).rows.length;
  check("reminder while documents are pending", await due() === 1);
  await q(`update task_documents set received=true where task_id='${tk}'`);
  check("no reminder once everything is received", await due() === 0);
  await q(`update firms set auto_reminder_enabled=false where id='${firmA}'`);
}
// 0021: a reviewer without "See and work on all tasks"
{
  const tick = (perm, on) => as(P, `select public.set_role_permission('manager','${perm}',${on})`);
  const M2 = '55555555-5555-5555-5555-555555555555';
  await db.exec(`insert into auth.users values ('${M2}','m2@x.com'); insert into users (id, firm_id, name, email, role) values ('${M2}','${firmA}','Mgr2','m2@x.com','manager');`);
  await tick("tasks_all", false);
  const C3 = (await as(P, `insert into clients (name) values ('Review client') returning id`)).rows[0].id;
  const mk = async (title, reviewer) => (await as(P, `insert into tasks (client_id, title, assigned_to, reviewer_id, due_date) values ('${C3}','${title}','${M}',${reviewer ? `'${reviewer}'` : "null"},'2020-01-01') returning id`)).rows[0].id;
  const R1 = await mk("reviewed by M2", M2), R2 = await mk("not for M2", null);
  await q(`insert into task_documents (firm_id, task_id, document_name) values ('${firmA}','${R1}','Bank'),('${firmA}','${R2}','Bank')`);
  const sum = async (u) => (await as(u, `select public.dashboard_summary('2026-12-28') s`)).rows[0].s;
  const data = async (u) => (await as(u, `select public.dashboard_data('2026-12-28', null, '{}', '{"in_progress":"2100-01-01","ready_for_review":"2100-01-01","not_started":"2100-01-01"}') d`)).rows[0].d;

  r = await as(M2, `select id from tasks`); check("reviewer sees only the task they review", r.rows?.length === 1 && r.rows[0].id === R1, r);
  r = await as(M2, `select task_id from task_documents`); check("reviewer sees that task's checklist only", r.rows?.length === 1 && r.rows[0].task_id === R1, r);
  r = await as(M2, `select distinct task_id from task_activity`); check("reviewer sees that task's history only", r.rows?.length === 1 && r.rows[0].task_id === R1, r);
  r = await as(M2, `insert into task_activity (task_id, user_id, action, comment) values ('${R1}','${M2}','comment','hi') returning id`); check("reviewer comments", r.rows?.length === 1, r);
  r = await as(M2, `insert into task_activity (task_id, user_id, action, comment) values ('${R2}','${M2}','comment','hi')`); check("no comment on others' tasks", !!r.error, r);
  // Work still going on: look only
  r = await as(M2, `update tasks set status='in_progress' where id='${R1}' returning id`); check("reviewer cannot start the work", r.rows?.length === 0, r);
  r = await as(M2, `update task_documents set received=true where task_id='${R1}' returning id`); check("reviewer cannot tick documents yet", r.rows?.length === 0, r);
  r = await as(M2, `insert into task_documents (task_id, document_name) values ('${R1}','x')`); check("reviewer cannot add documents yet", !!r.error, r);
  r = await as(M2, `select public.log_follow_up('${R1}','call','x')`); check("reviewer cannot log follow-ups yet", !!r.error, r);
  check("reviewed task is not in the reviewer's own counts", (await sum(M2)).overdue === 0 && (await sum(M2)).workload.length === 0, await sum(M2));
  check("own tasks are counted", (await sum(M)).overdue >= 2, await sum(M));
  // Ready for review
  await as(M, `update tasks set status='in_progress' where id='${R1}'`);
  r = await as(M, `update tasks set status='ready_for_review', reviewer_id='${M2}' where id='${R1}' returning id`); check("manager sends to another manager", r.rows?.length === 1, r);
  r = await as(M2, `select 1 from notifications where task_id='${R1}' and kind='review'`); check("reviewer gets the notice", r.rows?.length === 1, r);
  let d = await data(M2); check("review shows on the dashboard, not in own work", d.review.count === 1 && d.stuck.count === 0 && d.summary.ready_for_review === 0, d);
  r = await as(M2, `update tasks set assigned_to='${M2}' where id='${R1}'`); check("reviewer cannot reassign", !!r.error, r);
  r = await as(M2, `update tasks set reviewer_id='${P}' where id='${R1}'`); check("reviewer cannot hand the review on", !!r.error, r);
  r = await as(M2, `update task_documents set received=true where task_id='${R1}' returning id`); check("reviewer ticks documents in review", r.rows?.length === 1, r);
  r = await as(M2, `update tasks set status='in_progress' where id='${R1}' returning id`); check("reviewer sends back", r.rows?.length === 1, r);
  r = await as(M, `select 1 from notifications where task_id='${R1}' and kind='sent_back'`); check("assignee gets the notice", r.rows?.length === 1, r);
  r = await as(M2, `update tasks set title='x' where id='${R1}' returning id`); check("reviewer is back to looking only", r.rows?.length === 0, r);
  await as(M, `update tasks set status='ready_for_review' where id='${R1}'`);
  await tick("tasks_close", false);
  r = await as(M2, `update tasks set status='filed' where id='${R1}'`); check("reviewer without tasks_close cannot file", !!r.error, r);
  await tick("tasks_close", true);
  r = await as(M2, `update tasks set status='filed' where id='${R1}' returning id`); check("reviewer approves and files", r.rows?.length === 1, r);
  r = await as(M2, `update tasks set acknowledgement_no='AA9' where id='${R1}' returning id`); check("reviewer corrects the ARN", r.rows?.length === 1, r);
  // Another reviewer chosen: access ends
  await as(P, `update tasks set reviewer_id='${P}' where id='${R1}'`);
  r = await as(M2, `select id from tasks`); check("access ends when someone else reviews", r.rows?.length === 0, r);
  r = await as(O, `select id from tasks where id='${R1}'`); check("other firm still sees nothing", r.rows?.length === 0, r);
  await tick("tasks_all", true);
  r = await as(M2, `select id from tasks where id='${R2}'`); check("manager with tasks_all sees all again", r.rows?.length === 1, r);
}
// A reviewer per client (0022)
{
  const cl = (await as(P, `insert into clients (name, default_reviewer_id) values ('Rev client','${M}') returning id`)).rows[0].id;
  const system = () => db.exec(`select set_config('request.jwt.claim.sub','',false)`);
  const make = async (title, source) => (await system(),
    await q(`insert into tasks (firm_id, client_id, title, assigned_to, source, status) values ('${firmA}','${cl}','${title}','${P}','${source}','in_progress') returning id, reviewer_id`)).rows[0];
  let t = await make("engine", "recurring"); check("recurring task starts with the client's reviewer", t.reviewer_id === M, t);
  t = await make("by hand", "manual"); check("manual task without reviewer stays so", t.reviewer_id === null, t);
  r = await as(P, `update tasks set status='ready_for_review' where id='${t.id}' returning reviewer_id`); check("review goes to the client's reviewer", r.rows?.[0]?.reviewer_id === M, r);
  await db.exec(`update users set active=false where id='${M}'`);
  t = await make("engine 2", "recurring"); check("not someone whose login is off", t.reviewer_id === null, t);
  r = await as(P, `update tasks set status='ready_for_review' where id='${t.id}' returning reviewer_id`); check("then the first partner reviews", r.rows?.[0]?.reviewer_id === P, r);
  await db.exec(`update users set active=true where id='${M}'`);
  await db.exec(`update clients set default_reviewer_id='${S}' where id='${cl}'`);
  t = await make("engine 3", "recurring"); check("a staff member is never the reviewer", t.reviewer_id === null, t);
}
// A reviewer per compliance, and in bulk (0027)
{
  const ty = Object.fromEntries((await q(`select code, id from compliance_types where firm_id='${firmA}'`)).rows.map((x) => [x.code, x.id]));
  const cl = (await as(P, `insert into clients (name, default_reviewer_id) values ('Two jobs','${M}') returning id`)).rows[0].id;
  const map = (code, rev) => as(P, `insert into client_compliances (client_id, compliance_type_id, start_period, reviewer_id) values ('${cl}','${ty[code]}','Jan-2027',${rev ? `'${rev}'` : "null"})`);
  await map("GSTR3B", P); await map("TDSPAY", null);
  const make = async (code, period, status = "in_progress") => {
    await db.exec(`select set_config('request.jwt.claim.sub','',false)`);
    return (await q(`insert into tasks (firm_id, client_id, compliance_type_id, period_label, title, assigned_to, source, status) values ('${firmA}','${cl}',${code ? `'${ty[code]}'` : "null"},'${period}','${code} ${period}','${S}','recurring','${status}') returning id, reviewer_id`)).rows[0];
  };
  const rev = async (id) => (await q(`select reviewer_id from tasks where id='${id}'`)).rows[0].reviewer_id;
  const set = (uid, types, to, tasks = true, id = cl) => as(uid, `select public.set_reviewers(array['${id}']::uuid[], ${types ? `array[${types.map((c) => `'${ty[c]}'`)}]::uuid[]` : "null"}, ${to ? `'${to}'` : "null"}, ${tasks}) r`);
  const g = await make("GSTR3B", "Jan-2027"), d = await make("TDSPAY", "Jan-2027"), other = await make(null, "x");
  check("task starts with the compliance's reviewer", g.reviewer_id === P, g);
  check("otherwise with the client's reviewer", d.reviewer_id === M && other.reviewer_id === M, [d, other]);
  await db.exec(`update tasks set reviewer_id=null where id='${g.id}'`);
  r = await as(P, `update tasks set status='ready_for_review' where id='${g.id}' returning reviewer_id`); check("sent for review: the compliance's reviewer", r.rows?.[0]?.reviewer_id === P, r);
  await db.exec(`update users set active=false where id='${P}'`);
  check("compliance reviewer with login off: the client's reviewer", (await make("GSTR3B", "Feb-2027")).reviewer_id === M);
  await db.exec(`update users set active=true where id='${P}'`);

  r = await set(P, null, P); check("client's reviewer changed, own-reviewer compliance left alone", r.rows?.[0].r.changed === 1 && r.rows[0].r.tasks === 2 && await rev(d.id) === P && await rev(other.id) === P, r);
  r = await set(P, ["GSTR3B", "TDSPAY"], M); check("bulk change of compliances and open tasks", r.rows?.[0].r.changed === 2 && await rev(g.id) === M && await rev(d.id) === M && await rev(other.id) === P, r);
  r = await set(P, ["TDSPAY"], null, false); check("without the tick, tasks stay", r.rows?.[0].r.changed === 1 && r.rows[0].r.tasks === 0 && await rev(d.id) === M, r);
  r = await set(P, ["TDSPAY"], null); check("blank: tasks go to the client's reviewer", await rev(d.id) === P, r);
  await db.exec(`select set_config('request.jwt.claim.sub','',false); update tasks set status='not_applicable', status_reason='x' where id='${d.id}'`);
  await set(P, ["TDSPAY"], M); check("closed tasks are not changed", await rev(d.id) === P);
  await as(P, `update clients set default_reviewer_id=null where id='${cl}'`);
  await set(P, ["GSTR3B"], null); check("a task in review never loses its reviewer", await rev(g.id) === M);
  r = await set(P, ["GSTR3B"], S); check("staff cannot be made reviewer", !!r.error, r);
  r = await set(P, ["GSTR3B"], O); check("nor someone of another firm", !!r.error, r);
  r = await set(S, ["GSTR3B"], M); check("staff cannot change reviewers", !!r.error, r);
  r = await set(S, null, M, false); check("staff cannot change clients' reviewers", !!r.error, r);
  r = await set(O, ["GSTR3B"], O); check("another firm changes nothing", r.rows?.[0].r.changed === 0 && r.rows[0].r.tasks === 0, r);
  await as(P, `select public.set_role_permission('manager','tasks_all',false)`);
  r = await set(M, ["TDSPAY"], P); check("without 'give work to others' tasks cannot be changed", !!r.error, r);
  r = await set(M, ["TDSPAY"], P, false); check("but the compliance setting can", r.rows?.[0].r.changed === 1, r);
  await as(P, `select public.set_role_permission('manager','tasks_all',true)`);
}
// Go-live due dates (0025): run again over a filled calendar
{
  const T = Object.fromEntries((await q(`select code, id, default_due_rule rule from compliance_types where firm_id='${firmA}'`)).rows.map((x) => [x.code, x]));
  check("TCS return follows the TDS dates", T.TCSRET.rule === "M+1:31; Mar=M+2:31", T.TCSRET);
  const add = (code, label, start, due, ext = "null", note = "null") =>
    q(`insert into due_dates (firm_id, compliance_type_id, period_label, period_start, due_date, extended_due_date, notes) values ('${firmA}','${T[code].id}','${label}','${start}','${due}',${ext},${note})
       on conflict (firm_id, compliance_type_id, period_label) where not is_deleted do update set due_date=excluded.due_date, extended_due_date=excluded.extended_due_date, notes=excluded.notes`);
  await add("TCSRET", "Q2 FY 2026-27", "2026-07-01", "2026-10-15");
  await add("TCSRET", "Q3 FY 2026-27", "2026-10-01", "2027-01-15");
  await add("TCSRET", "Q4 FY 2026-27", "2027-01-01", "2027-05-15");
  await add("AOC4", "FY 2025-26", "2025-04-01", "2026-10-30");
  await add("MGT7", "FY 2025-26", "2025-04-01", "2026-11-29", "'2027-02-10'", "'by hand'");
  await add("GSTR3B", "Nov-2026", "2026-11-01", "2026-12-20", "null", "'Test extension'");
  const cl = (await as(P, `insert into clients (name) values ('Co') returning id`)).rows[0].id;
  await as(P, `insert into client_compliances (client_id, compliance_type_id, start_period) values ('${cl}','${T.AOC4.id}','FY 2025-26')`);
  await db.exec(`select set_config('request.jwt.claim.sub','',false)`);
  const file = fs.readFileSync(new URL("0025_golive_due_dates.sql", dir), "utf8");
  await db.exec(file); await db.exec(file);
  const d = Object.fromEntries((await q(`select t.code||' '||d.period_label k, d.due_date::text due, d.extended_due_date::text ext, d.notes from due_dates d join compliance_types t on t.id=d.compliance_type_id where d.firm_id='${firmA}' and not d.is_deleted`)).rows.map((x) => [x.k, x]));
  check("upcoming TCS dates move to the month end, past ones stay", d["TCSRET Q2 FY 2026-27"].due === "2026-10-15" && d["TCSRET Q3 FY 2026-27"].due === "2027-01-31" && d["TCSRET Q4 FY 2026-27"].due === "2027-05-31", d);
  check("AOC-4 extended, original date kept", d["AOC4 FY 2025-26"].due === "2026-10-30" && d["AOC4 FY 2025-26"].ext === "2027-01-31", d);
  check("an extension entered by hand is kept", d["MGT7 FY 2025-26"].ext === "2027-02-10" && d["MGT7 FY 2025-26"].notes === "by hand", d);
  check("test note cleared", d["GSTR3B Nov-2026"].notes === null && d["GSTR3B Nov-2026"].due === "2026-12-20", d);
  r = await as(P, `select period_label, due_date::text d from public.generate_recurring_tasks(true, 30, '2027-01-01') where client_id='${cl}'`);
  check("extended AOC-4 becomes a task on 1 January", r.rows?.length === 1 && r.rows[0].period_label === "FY 2025-26" && r.rows[0].d === "2027-01-31", r);
}
// Office holidays (0024)
{
  r = await as(M, `insert into firm_holidays (day, name) values ('2027-01-26','Republic Day') returning id, firm_id`); check("manager adds a holiday, firm filled", r.rows?.[0]?.firm_id === firmA, r);
  const h = r.rows[0].id;
  r = await as(M, `insert into firm_holidays (day, name) values ('2027-01-26','Again')`); check("one holiday per day", !!r.error, r);
  r = await as(S, `select name from firm_holidays`); check("staff sees holidays", r.rows?.length === 1, r);
  r = await as(S, `insert into firm_holidays (day, name) values ('2027-01-27','x')`); check("staff cannot add a holiday", !!r.error, r);
  r = await as(S, `update firm_holidays set is_deleted=true where id='${h}' returning id`); check("staff cannot remove a holiday", r.rows?.length === 0, r);
  r = await as(O, `select id from firm_holidays`); check("other firm does not see holidays", r.rows?.length === 0, r);
  r = await as(P, `update firm_holidays set is_deleted=true where id='${h}' returning id`); check("partner removes a holiday", r.rows?.length === 1, r);
  r = await as(P, `insert into firm_holidays (day, name) values ('2027-01-26','Republic Day') returning id`); check("a removed day can be added again", r.rows?.length === 1, r);
  // The 2027 list goes only to a firm without one, also when the file runs again.
  await db.exec(fs.readFileSync(new URL("0024_holidays.sql", dir), "utf8"));
  r = await as(O, `select count(*)::int n, sum((name='Diwali')::int)::int d from firm_holidays`); check("2027 list filled in", r.rows?.[0].n === 12 && r.rows[0].d === 5, r);
  r = await as(P, `select count(*)::int n from firm_holidays`); check("an existing list is left alone", r.rows?.[0].n === 2, r);
}
// AOP client type (0026)
{
  r = await as(P, `insert into clients (name, type, mobile) values ('Society','aop','+17325550123') returning type`); check("AOP client can be saved", r.rows?.[0]?.type === "aop", r);
  r = await as(P, `insert into clients (name, type) values ('Club','club')`); check("unknown client type refused", !!r.error, r);
}
// Work steps inside a task (0028)
{
  await as(P, `insert into compliance_types (code, name, category, frequency, default_due_rule) values ('MACC','Monthly accounting','Other','monthly','M+1:10')`);
  const T = (await q(`select id from compliance_types where firm_id='${firmA}' and code='MACC'`)).rows[0].id;
  const cl = (await as(P, `insert into clients (name) values ('Steps Co') returning id`)).rows[0].id;
  const cl2 = (await as(P, `insert into clients (name) values ('Steps Two') returning id`)).rows[0].id;
  await as(P, `insert into client_compliances (client_id, compliance_type_id, start_period) values ('${cl}','${T}','Jan-2027'),('${cl2}','${T}','Jan-2027')`);
  const save = (uid, steps, tasks = true) => as(uid, `select public.save_compliance_steps('${T}','${JSON.stringify(steps)}'::jsonb,${tasks}) n`);
  const std = async () => (await q(`select id, name from compliance_steps where compliance_type_id='${T}' and not is_deleted order by position`)).rows;
  const steps = async (t) => (await q(`select id, name, state, origin, done_by, done_at from task_steps where task_id='${t}' and not is_deleted order by position`)).rows;
  const names = async (t) => (await steps(t)).map((x) => x.name).join();
  const task = async (t) => (await q(`select status, steps_total n, steps_done d from tasks where id='${t}'`)).rows[0];
  const make = async (c, period, who = S) => (await as(P, `insert into tasks (client_id, compliance_type_id, period_label, title, assigned_to, reviewer_id) values ('${c}','${T}','${period}','Acc ${period}','${who}','${M}') returning id`)).rows[0].id;
  const mark = (uid, id, state) => as(uid, `update task_steps set state='${state}' where id='${id}' returning done_by, done_at`);

  const before = await make(cl, "Dec-2026");
  check("no steps: numbers are 0", (await task(before)).n === 0);
  r = await save(S, [{ name: "x" }]); check("staff cannot set steps", !!r.error, r);
  r = await save(O, [{ name: "x" }]); check("another firm cannot set steps", !!r.error, r);
  r = await as(P, `insert into compliance_steps (firm_id, compliance_type_id, name) values ('${firmA}','${T}','x')`); check("steps are saved only through the function", !!r.error, r);
  r = await save(M, [{ name: "Bills" }, { name: "Bank" }, { name: "bank " }]); check("same step twice refused", !!r.error, r);
  r = await save(M, [{ name: "Bills" }, { name: " Bank " }, { name: "Journals" }]); check("manager sets steps, open task gets them", r.rows?.[0].n === 1 && await names(before) === "Bills,Bank,Journals", r);
  r = await save(M, await std()); check("saving again changes nothing", r.rows?.[0].n === 0, r);
  r = await as(O, `select id from compliance_steps`); check("other firm does not see steps", r.rows?.length === 0, r);

  // One client: without Journals, with an extra step.
  let st = await std();
  await as(M, `update client_compliances set steps_off=array['${st[2].id}']::uuid[], steps_extra='{"Stock check"}' where client_id='${cl}' and compliance_type_id='${T}'`);
  r = await as(S, `select public.sync_client_steps('${cl}','${T}')`); check("staff cannot sync a client's steps", !!r.error, r);
  r = await as(M, `select public.sync_client_steps('${cl}','${T}') n`); check("client's own steps reach its open task", r.rows?.[0].n === 1 && await names(before) === "Bills,Bank,Stock check", await steps(before));
  const t1 = await make(cl, "Jan-2027"), t2 = await make(cl2, "Jan-2027", S2);
  check("new tasks start with the client's list", await names(t1) === "Bills,Bank,Stock check" && await names(t2) === "Bills,Bank,Journals");
  r = await q(`select count(*)::int n from task_activity where task_id='${t1}'`); check("copied steps do not fill the history", r.rows[0].n === 1, r);

  // Working on it.
  let s1 = await steps(t1);
  r = await as(S2, `select id from task_steps where task_id='${t1}'`); check("staff does not see others' steps", r.rows?.length === 0, r);
  r = await mark(S2, s1[0].id, "done"); check("staff cannot tick others' steps", r.rows?.length === 0, r);
  await as(P, `select public.set_role_permission('manager','tasks_all',false)`);
  r = await mark(M, s1[0].id, "done"); check("reviewer cannot tick before review", r.rows?.length === 0, r);
  r = await mark(S, s1[0].id, "done"); check("staff ticks a step: who and when saved", r.rows?.[0]?.done_by === S && !!r.rows[0].done_at, r);
  let k = await task(t1); check("first tick starts the task", k.status === "in_progress" && k.n === 3 && k.d === 1, k);
  r = await as(S, `update tasks set status='ready_for_review' where id='${t1}'`); check("not for review with steps to do", /2 steps are still to do/.test(r.error ?? ""), r);
  r = await as(P, `update tasks set status='filed' where id='${t1}'`); check("nor straight to filed", /2 steps are still to do/.test(r.error ?? ""), r);
  await mark(S, s1[1].id, "done"); await mark(S, s1[2].id, "not_needed");
  k = await task(t1); check("not needed is left out of the count", k.n === 2 && k.d === 2, k);
  r = await as(S, `update task_steps set done_by='${M}', name='z', origin='standard' where id='${s1[0].id}' returning done_by, name`); check("who did it and the name cannot be changed", r.rows?.[0]?.done_by === S && r.rows[0].name === "Bills", r);
  r = await as(S, `update tasks set steps_total=9, steps_done=9 where id='${t1}' returning steps_total n, steps_done d`); check("the numbers cannot be typed in", r.rows?.[0]?.n === 2 && r.rows[0].d === 2, r);
  r = await as(S, `insert into task_steps (task_id, name, state, origin) values ('${t1}','GST ledger','done','standard') returning id, state, origin`); check("staff adds a step to own task, to do", r.rows?.[0]?.state === "pending" && r.rows[0].origin === "task", r);
  const extra = r.rows[0].id;
  r = await as(S, `insert into task_steps (task_id, name) values ('${t1}','gst LEDGER')`); check("no step twice", /already/.test(r.error ?? ""), r);
  r = await as(S, `insert into task_steps (task_id, name) values ('${t2}','x')`); check("staff cannot add to others' task", !!r.error, r);
  r = await as(S, `update task_steps set is_deleted=true where id='${extra}'`); check("staff cannot remove a step", !!r.error, r);
  await mark(S, extra, "done");
  r = await as(S, `update tasks set status='ready_for_review' where id='${t1}' returning status`); check("all done: sent for review", r.rows?.[0]?.status === "ready_for_review", r);
  r = await mark(M, s1[1].id, "pending"); check("reviewer unticks a step in review", r.rows?.length === 1 && r.rows[0].done_by === null, r);
  r = await as(P, `update tasks set status='filed' where id='${t1}'`); check("then it cannot be filed", /1 step is still to do/.test(r.error ?? ""), r);
  await mark(M, s1[1].id, "done");
  r = await as(P, `update tasks set status='filed' where id='${t1}' returning status`); check("filed once all is done", r.rows?.[0]?.status === "filed", r);
  r = await mark(S, s1[0].id, "pending"); check("steps of a closed task are locked", /closed/.test(r.error ?? ""), r);
  r = await q(`select action||':'||new_value a from task_activity where task_id='${t1}' and action like 'step_%'`); check("history of the steps", ["step_done:Bills", "step_not_needed:Stock check", "step_added:GST ledger", "step_pending:Bank"].every((a) => r.rows.some((x) => x.a === a)), r);
  await as(P, `select public.set_role_permission('manager','tasks_all',true)`);

  // Changing the standard list later.
  const s2 = await steps(t2);
  await mark(S2, s2[1].id, "done");
  await as(S2, `insert into task_steps (task_id, name) values ('${t2}','Only here')`);
  r = await as(P, `update task_steps set is_deleted=true where id='${s2[2].id}' returning id`); check("partner removes a step from one task", r.rows?.length === 1, r);
  st = await std();
  r = await save(M, [{ name: "Payroll" }, { id: st[0].id, name: "Bills booking" }, { id: st[2].id, name: "Journals" }], false); check("without the tick, tasks stay", r.rows?.[0].n === 0 && await names(t2) === "Bills,Bank,Only here", r);
  r = await save(M, await std()); check("list change: added, renamed, done step kept, removed one stays away", await names(t2) === "Payroll,Bills booking,Bank,Only here" || await names(t2) === "Payroll,Bank,Bills booking,Only here", await steps(t2));
  check("closed task keeps its steps", await names(t1) === "Bills,Bank,Stock check,GST ledger", await steps(t1));
  check("client's choices survive the change", await names(before) === "Payroll,Bills booking,Stock check", await steps(before));
  k = await task(t2); check("numbers follow", k.n === 4 && k.d === 1, k);

  // The daily job makes them too.
  await db.exec(`reset role; select set_config('request.jwt.claim.sub','',false)`);
  await q(`insert into due_dates (firm_id, compliance_type_id, period_label, period_start, due_date) values ('${firmA}','${T}','Feb-2027','2027-02-01','2027-03-10')`);
  await q(`select count(*) from public.generate_recurring_tasks(false, 30, '2027-03-01')`);
  r = await q(`select steps_total n, status from tasks where client_id='${cl}' and period_label='Feb-2027'`); check("recurring task starts with its steps", r.rows[0]?.n === 3 && r.rows[0].status === "not_started", r);
  await db.exec(fs.readFileSync(new URL("0028_task_steps.sql", dir), "utf8"));
}
// deactivated staff loses everything
await db.exec(`update users set active=false where id='${S2}'`);
r = await as(S2, `select count(*)::int n from users`); check("inactive user sees nothing", r.rows?.[0].n === 0, r);
r = await as(S2, `select public.app_context() c`); check("inactive user gets no context", r.rows?.[0]?.c === null, r);
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
