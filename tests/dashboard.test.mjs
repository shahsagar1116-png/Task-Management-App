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
