// Unit tests for the 8 AM emails. Run with: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { morningEmails, partnerEmail, staffEmail } from "../src/lib/morning.ts";

const P = { id: "p", name: "Sagar", email: "p@x.com", role: "partner" };
const S = { id: "s", name: "Vidhi", email: "s@x.com", role: "staff" };
const S2 = { id: "s2", name: "Ravi", email: "r@x.com", role: "staff" };
const task = (id, assigned_to, due_date, extra = {}) => ({
  id, title: `GSTR-3B – Nov-2026 ${id}`, status: "not_started", due_date, assigned_to, client_name: "Zeta Traders", next_follow_up_on: null, ...extra,
});
const digest = {
  today: "2026-12-07",
  counts: { overdue: 2, due_this_week: 1, waiting_on_client: 1, ready_for_review: 0, completed_this_month: 3, follow_ups_today: 1 },
  tasks: [
    task("a", "s", "2026-12-01"),
    task("b", "s", "2026-12-07", { status: "waiting_on_client" }),
    task("c", "s", "2026-12-14"),
    task("d", null, "2026-12-05"),
  ],
  users: [P, S, S2],
};
const opts = { firmName: "Sagar B Shah & Associates", appUrl: "https://app.example" };

test("staff email lists own overdue and next-7-day tasks with DD-MM-YYYY", () => {
  const m = staffEmail(digest, S, opts);
  assert.ok(m);
  assert.equal(m.to, "s@x.com");
  assert.match(m.subject, /1 overdue, 2 due this week \(07-12-2026\)/);
  assert.match(m.text, /OVERDUE \(1\)\n• Zeta Traders – GSTR-3B – Nov-2026 a \(6 days overdue, Not started\)/);
  assert.match(m.text, /due today, Waiting on client/);
  assert.match(m.text, /due 14-12-2026/);
  assert.match(m.text, /https:\/\/app\.example\/tasks/);
});

test("no staff email when a person has nothing due", () => {
  assert.equal(staffEmail(digest, S2, opts), null);
});

test("partner email has counts, per-person lines and the overdue list", () => {
  const m = partnerEmail(digest, P, opts);
  assert.match(m.subject, /2 overdue, 1 due this week/);
  assert.match(m.text, /Completed this month: 3/);
  assert.match(m.text, /• Vidhi: 1 \/ 2/);
  assert.match(m.text, /• Not assigned: 1 \/ 0/);
  assert.match(m.text, /OVERDUE TASKS \(2\)/);
  assert.match(m.text, /a \(6 days overdue, Not started · Vidhi\)/);
  assert.match(m.text, /d \(2 days overdue, Not started · Not assigned\)/);
});

test("partner email says so when nothing is overdue", () => {
  const m = partnerEmail({ ...digest, tasks: [task("c", "s", "2026-12-14")] }, P, opts);
  assert.match(m.text, /No overdue tasks/);
});

test("everyone: partner summary, staff with tasks only", () => {
  const all = morningEmails(digest, opts);
  assert.deepEqual(all.map((m) => `${m.userId}:${m.kind}`), ["p:partner", "s:staff"]);
});
