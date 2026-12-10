// Unit tests for the task workflow rules. Run with: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays, canMove, daysBetween, dueTone, endOfWeek, istDate, nextStatuses, stageAge, taskDbError, taskTitle } from "../src/lib/tasks.ts";

test("days in the current stage and when work is stuck", () => {
  assert.equal(daysBetween("2026-12-01", "2026-12-10"), 9);
  assert.equal(daysBetween("2026-12-10", "2026-12-01"), -9);
  assert.equal(istDate("2026-12-09T20:00:00Z"), "2026-12-10"); // 1:30 AM IST next day
  assert.deepEqual(stageAge("ready_for_review", "2026-12-08T05:00:00Z", "2026-12-10"), { days: 2, stuck: true });
  assert.deepEqual(stageAge("in_progress", "2026-12-08T05:00:00Z", "2026-12-10"), { days: 2, stuck: false });
  assert.deepEqual(stageAge("filed", "2026-11-01T05:00:00Z", "2026-12-10"), { days: 39, stuck: false });
  assert.equal(stageAge("in_progress", null, "2026-12-10"), null);
});

test("staff move work forward but never close it", () => {
  assert.deepEqual(nextStatuses("not_started", false), ["waiting_on_client", "in_progress"]);
  assert.deepEqual(nextStatuses("in_progress", false), ["waiting_on_client", "ready_for_review"]);
  assert.deepEqual(nextStatuses("ready_for_review", false), ["in_progress"]);
  assert.deepEqual(nextStatuses("filed", false), []);
  assert.equal(canMove("not_started", "ready_for_review", false), false);
});

test("partner or manager files, marks not applicable, and reopens", () => {
  assert.deepEqual(nextStatuses("ready_for_review", true), ["in_progress", "filed", "not_applicable"]);
  assert.deepEqual(nextStatuses("not_started", true), ["waiting_on_client", "in_progress", "not_applicable"]);
  assert.equal(canMove("in_progress", "filed", true), true);
  assert.equal(canMove("in_progress", "filed", false), false);
  assert.equal(canMove("not_started", "filed", true), false);
  assert.deepEqual(nextStatuses("filed", true), ["in_progress"]);
  assert.deepEqual(nextStatuses("not_applicable", true), ["in_progress"]);
});

test("overdue in red, due within 3 days in amber", () => {
  const today = "2026-12-05";
  assert.equal(dueTone("2026-12-04", "in_progress", today), "overdue");
  assert.equal(dueTone("2026-12-05", "in_progress", today), "soon");
  assert.equal(dueTone("2026-12-08", "not_started", today), "soon");
  assert.equal(dueTone("2026-12-09", "not_started", today), null);
  assert.equal(dueTone("2026-12-01", "filed", today), null);
  assert.equal(dueTone("2026-12-01", "not_applicable", today), null);
  assert.equal(dueTone(null, "in_progress", today), null);
});

test("week ends on Sunday", () => {
  assert.equal(endOfWeek("2026-12-05"), "2026-12-06"); // Saturday
  assert.equal(endOfWeek("2026-12-06"), "2026-12-06"); // Sunday
  assert.equal(endOfWeek("2026-12-07"), "2026-12-13"); // Monday
  assert.equal(addDays("2026-12-30", 3), "2027-01-02");
});

test("task titles and error messages", () => {
  assert.equal(taskTitle("GSTR-3B (monthly)", "Nov-2026"), "GSTR-3B – Nov-2026");
  assert.equal(taskTitle("TDS return 24Q / 26Q / 27Q", "Q3 FY 2026-27"), "TDS return 24Q / 26Q / 27Q – Q3 FY 2026-27");
  assert.match(taskDbError('duplicate key value violates unique constraint "tasks_client_compliance_period_uniq"'), /already has a task/);
  assert.equal(taskDbError("A task cannot move from not_started to filed"), "A task cannot move from “Not started” to “Filed / Completed”.");
});
