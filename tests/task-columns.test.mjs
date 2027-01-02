// Unit tests for the task list's columns and sorting. Run with: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { TASK_COLUMN_SET, TASK_COLUMNS, nextTaskSort, parseTaskSort, sortTasks } from "../src/lib/task-columns.ts";
import { columnsToCookie, moveColumn, readColumns, usualColumns } from "../src/lib/table-columns.ts";
import { nextClientSort, parseClientListSort, sortClientList } from "../src/lib/client-columns.ts";
import { parsePeriodLabel } from "../src/lib/compliance.ts";

const columnsFromCookie = (text) => readColumns(TASK_COLUMN_SET, text);
const defaultColumns = () => usualColumns(TASK_COLUMN_SET);
const keys = (l) => l.map((c) => c.key);

test("column set-up survives being saved and read again", () => {
  let cols = moveColumn(defaultColumns(), "status", 1);
  cols = cols.map((c) => (c.key === "gstin" ? { ...c, shown: true, width: 300 } : c.key === "code" ? { ...c, shown: false } : c));
  assert.deepEqual(columnsFromCookie(columnsToCookie(cols)), cols);
  assert.equal(keys(cols)[1], "status");
});

test("bad, missing and new columns in the saved set-up", () => {
  assert.deepEqual(columnsFromCookie(undefined), defaultColumns());
  assert.deepEqual(columnsFromCookie("<script>.x_1"), defaultColumns());
  const cols = columnsFromCookie("status_5.-task_9999.status_200.client_200");
  assert.equal(cols.length, TASK_COLUMNS.length);
  assert.deepEqual(cols[0], { key: "task", width: 700, shown: true }); // always first and shown
  assert.equal(cols.find((c) => c.key === "status").width, 70);
  assert.equal(keys(cols)[keys(cols).indexOf("client") + 1], "period"); // new column goes after its usual neighbour
});

test("Task stays first when columns move", () => {
  const d = defaultColumns();
  assert.deepEqual(moveColumn(d, "task", 3), d);
  assert.equal(keys(moveColumn(d, "due", 0))[0], "task");
  assert.equal(keys(moveColumn(d, "code", 99)).at(-1), "code");
});

test("sort from the address, and clicking a heading twice", () => {
  assert.equal(parseTaskSort("-client"), "-client");
  assert.equal(parseTaskSort("nonsense"), "due");
  assert.equal(nextTaskSort("due", "client"), "client");
  assert.equal(nextTaskSort("client", "client"), "-client");
  assert.equal(nextTaskSort("-client", "client"), "client");
});

test("status, priority, period and share done sort by meaning, blanks last both ways", () => {
  const t = (id, o) => ({ id, status: "not_started", priority: "normal", period_label: null, status_changed_at: null, steps_total: 0, steps_done: 0, clients: null, task_documents: [], ...o });
  const start = (l) => parsePeriodLabel(l)?.start ?? null;
  const order = (rows, sort) => sortTasks(rows, sort, start).map((r) => r.id).join("");
  const st = [t("a", { status: "filed" }), t("b", { status: "in_progress" }), t("c", {}), t("d", { status: "ready_for_review" })];
  assert.equal(order(st, "status"), "cbda");
  assert.equal(order(st, "-status"), "adbc");
  assert.equal(order([t("a", {}), t("b", { priority: "low" }), t("c", { priority: "high" })], "priority"), "cab");
  const p = [t("a", {}), t("b", { period_label: "Jan-2027" }), t("c", { period_label: "Dec-2026" }), t("d", { period_label: "Q3 FY 2026-27" })];
  assert.equal(order(p, "period"), "dcba");
  assert.equal(order(p, "-period"), "bcda");
  const s = [t("a", {}), t("b", { steps_total: 4, steps_done: 1 }), t("c", { steps_total: 2, steps_done: 2 })];
  assert.equal(order(s, "steps"), "bca");
  assert.equal(order(s, "-steps"), "cba");
  const d = [t("a", {}), t("b", { task_documents: [{ received: true }, { received: false }] }), t("c", { task_documents: [{ received: false }] })];
  assert.equal(order(d, "documents"), "cba");
  const g = [t("a", { status_changed_at: "2027-01-01T00:00:00Z" }), t("b", { status_changed_at: "2026-12-01T00:00:00Z" }), t("c", { status: "filed", status_changed_at: "2026-01-01T00:00:00Z" })];
  assert.equal(order(g, "-stage"), "bac"); // most days first, closed last
});

test("client list: sort from the address, and sorting by GSTIN, tags and status with blanks last", () => {
  assert.equal(parseClientListSort("-code"), "-code");
  assert.equal(parseClientListSort("nonsense"), "name");
  assert.equal(nextClientSort("name", "name"), "-name");
  const c = (id, o) => ({ id, gstins: [], gstin_info: {}, tags: [], active: true, is_deleted: false, ...o });
  const order = (rows, sort) => sortClientList(rows, sort).map((r) => r.id).join("");
  const g = [c("a", {}), c("b", { gstins: ["27X"], gstin_info: { "27X": { scheme: "qrmp" } } }), c("c", { gstins: ["24X"], gstin_info: { "24X": { scheme: "monthly" } } })];
  assert.equal(order(g, "gstin"), "cba");
  assert.equal(order(g, "-gstin"), "bca");
  assert.equal(order(g, "filing"), "cba");
  assert.equal(order([c("a", {}), c("b", { tags: ["NRI"] }), c("c", { tags: ["Family returns", "ITR only"] })], "tags"), "cba");
  assert.equal(order([c("a", { is_deleted: true }), c("b", { active: false }), c("c", {})], "status"), "cba");
});
