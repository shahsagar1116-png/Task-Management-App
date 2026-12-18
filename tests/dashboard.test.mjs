// Unit tests for the dashboard status grid. Run with: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildGrid } from "../src/lib/dashboard.ts";

const A = { id: "a", name: "Zeta Traders", code: "SBS001" };
const B = { id: "b", name: "alpha & co", code: null };
const C = { id: "c", name: "Mid LLP", code: null };

test("grid: mapped clients plus clients with tasks, sorted, cells by period", () => {
  const g = buildGrid({
    periods: ["Apr-2026", "May-2026", "Jun-2026"],
    clients: [A, B],
    tasks: [
      { id: "t1", client_id: "a", period_label: "May-2026", status: "filed", due_date: "2026-06-20", client: A },
      { id: "t2", client_id: "c", period_label: "Jun-2026", status: "in_progress", due_date: "2026-07-20", client: C },
      { id: "t3", client_id: "b", period_label: "Apr-2026", status: "not_started", due_date: "2026-05-20", client: B },
      { id: "t4", client_id: "b", period_label: "Mar-2027", status: "not_started", due_date: "2027-04-20", client: B },
    ],
    today: "2026-07-01",
  });
  assert.deepEqual(g.rows.map((r) => r.client.id), ["b", "c", "a"]);
  assert.deepEqual(g.rows[0].cells, [{ taskId: "t3", status: "not_started", due: "2026-05-20", overdue: true }, null, null]);
  assert.equal(g.rows[1].cells[2].overdue, false);
  assert.equal(g.rows[2].cells[1].overdue, false, "filed is never overdue");
  assert.equal(g.rows[2].cells[0], null);
});

test("capacity: every active person listed, split by status, levels against team average", async () => {
  const { buildCapacity } = await import("../src/lib/dashboard.ts");
  const users = [
    { id: "u1", name: "Vidhi", role: "staff", active: true },
    { id: "u2", name: "Amit", role: "staff", active: true },
    { id: "u3", name: "Sagar", role: "partner", active: true },
    { id: "u4", name: "Old", role: "staff", active: false },
  ];
  const t = (assigned_to, status, due_date) => ({ assigned_to, status, due_date });
  const tasks = [
    ...Array.from({ length: 8 }, (_, i) => t("u1", i < 3 ? "in_progress" : "not_started", "2026-12-30")),
    t("u1", "waiting_on_client", "2026-12-10"), // overdue
    t("u1", "ready_for_review", "2026-12-20"), // this week
    t("u2", "in_progress", "2026-12-16"),
    t("u2", "filed", "2026-12-01"), // closed: ignored
    t("u4", "not_started", null), // inactive person still holding work
    t(null, "not_started", null),
  ];
  const { rows, average } = buildCapacity({ users, tasks, today: "2026-12-15", weekEnd: "2026-12-20" });
  assert.deepEqual(rows.map((r) => r.name), ["Vidhi", "Amit", "Old", "Sagar", "Not assigned"]);
  const v = rows[0];
  assert.equal(v.open, 10);
  assert.deepEqual(v.byStatus, { not_started: 5, in_progress: 3, waiting_on_client: 1, ready_for_review: 1 });
  assert.equal(v.overdue, 1);
  assert.equal(v.dueThisWeek, 1);
  assert.equal(average, 3); // (10 + 1 + 1 + 0) / 4 people
  assert.equal(v.level, "heavy");
  assert.equal(rows[1].level, "room");
  assert.equal(rows[3].level, "free");
});

test("grid: a client with two GSTINs gets a row for each", () => {
  const X1 = { id: "x", name: "Multi GST", code: null, gstin: "24AAAFS1234K1Z5", gstinLabel: "Ahmedabad" };
  const X2 = { id: "x", name: "Multi GST", code: null, gstin: "27AAAFS1234K1Z1", gstinLabel: "Mumbai" };
  const g = buildGrid({
    periods: ["Apr-2026", "May-2026"],
    clients: [X2, X1, A],
    tasks: [
      { id: "m1", client_id: "x", period_label: "Apr-2026", status: "filed", due_date: "2026-05-20", client: X1 },
      { id: "m2", client_id: "x", period_label: "Apr-2026", status: "in_progress", due_date: "2026-05-20", client: X2 },
    ],
    today: "2026-05-01",
  });
  assert.deepEqual(g.rows.map((r) => r.client.gstinLabel ?? r.client.name), ["Ahmedabad", "Mumbai", "Zeta Traders"]);
  assert.equal(g.rows[0].cells[0].taskId, "m1");
  assert.equal(g.rows[1].cells[0].taskId, "m2");
});
