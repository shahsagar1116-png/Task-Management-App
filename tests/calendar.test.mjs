// Unit tests for the task calendar. Run with: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { addMonths, calendarTone, groupByDay, monthWeeks, parseDay, startOfWeek, weekDays } from "../src/lib/calendar.ts";

test("weeks run Monday to Sunday", () => {
  assert.equal(startOfWeek("2026-12-12"), "2026-12-07"); // Saturday -> Monday
  assert.equal(startOfWeek("2026-12-13"), "2026-12-07"); // Sunday belongs to the week before
  assert.equal(startOfWeek("2026-12-14"), "2026-12-14");
  assert.deepEqual(weekDays("2026-12-31"), ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
});

test("a month is shown as whole weeks", () => {
  const w = monthWeeks("2026-12-12");
  assert.equal(w.length, 5);
  assert.equal(w[0][0], "2026-11-30");
  assert.equal(w[4][6], "2027-01-03");
  // February 2027 starts on a Monday and ends on a Sunday: exactly 4 weeks.
  assert.equal(monthWeeks("2027-02-10").length, 4);
  assert.equal(monthWeeks("2026-08-01").length, 6); // Aug 2026 starts on a Saturday
});

test("moving between months keeps the day where it can", () => {
  assert.equal(addMonths("2026-12-12", 1), "2027-01-12");
  assert.equal(addMonths("2027-01-31", 1), "2027-02-28");
  assert.equal(addMonths("2026-01-15", -1), "2025-12-15");
});

test("dates from the address are checked", () => {
  assert.equal(parseDay("2026-02-30", "2026-12-12"), "2026-12-12");
  assert.equal(parseDay("junk", "2026-12-12"), "2026-12-12");
  assert.equal(parseDay("2026-02-28", "2026-12-12"), "2026-02-28");
});

test("open work past its date shows as overdue; closed work keeps its status", () => {
  assert.equal(calendarTone("in_progress", "2026-12-11", "2026-12-12"), "overdue");
  assert.equal(calendarTone("in_progress", "2026-12-12", "2026-12-12"), "in_progress");
  assert.equal(calendarTone("filed", "2026-12-01", "2026-12-12"), "filed");
  assert.equal(calendarTone("not_applicable", "2026-12-01", "2026-12-12"), "not_applicable");
});

test("tasks are grouped by day, most urgent first", () => {
  const g = groupByDay(
    [
      { due_date: "2026-12-11", status: "filed", title: "A" },
      { due_date: "2026-12-11", status: "in_progress", title: "B" },
      { due_date: "2026-12-20", status: "not_started", title: "C" },
      { due_date: null, status: "not_started", title: "D" },
    ],
    "2026-12-12",
  );
  assert.deepEqual(g.get("2026-12-11").map((t) => t.title), ["B", "A"]);
  assert.equal(g.size, 2);
});
