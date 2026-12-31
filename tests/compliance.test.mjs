// Unit tests for period labels and due-date rules. Run with: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  calendarForFy,
  checkMappingPeriods,
  defaultStartPeriod,
  describeRule,
  dueDateFor,
  formatRule,
  fyStartYear,
  parsePeriodLabel,
  parseRule,
  periodsForFy,
  todayIst,
} from "../src/lib/compliance.ts";

const type = (frequency, rule, annual_label = "FY") => ({ frequency, default_due_rule: rule, annual_label, name: "X" });
const dues = (t, fy) => Object.fromEntries(calendarForFy(t, fy).map((r) => [r.period_label, r.due_date]));

test("financial year", () => {
  assert.equal(fyStartYear("2026-04-01"), 2026);
  assert.equal(fyStartYear("2027-03-31"), 2026);
  assert.equal(todayIst(new Date("2026-12-04T19:00:00Z")), "2026-12-05"); // 00:30 IST
});

test("period labels", () => {
  assert.deepEqual(periodsForFy("monthly", 2026).map((p) => p.label).slice(0, 2), ["Apr-2026", "May-2026"]);
  assert.equal(periodsForFy("monthly", 2026)[11].label, "Mar-2027");
  const q3 = periodsForFy("quarterly", 2026)[2];
  assert.deepEqual(q3, { label: "Q3 FY 2026-27", start: "2026-10-01", end: "2026-12-31" });
  assert.equal(periodsForFy("quarterly", 2026)[3].end, "2027-03-31");
  assert.deepEqual(periodsForFy("annual", 2026, "AY")[0].label, "AY 2027-28");
  assert.equal(periodsForFy("half-yearly", 2026)[1].label, "H2 FY 2026-27");
  assert.equal(parsePeriodLabel("nov-2026").label, "Nov-2026");
  assert.equal(parsePeriodLabel("Q3 FY 2026-27").end, "2026-12-31");
  assert.equal(parsePeriodLabel("AY 2027-28").start, "2026-04-01");
  assert.equal(parsePeriodLabel("FY 2026-28"), null);
  assert.equal(parsePeriodLabel("Q5 FY 2026-27"), null);
  assert.equal(parsePeriodLabel("Nov 2026"), null);
});

test("rules: parse, format, describe", () => {
  for (const r of ["M+1:20", "M+1:7; Mar=M+1:30", "M+1:25; skip=quarter-end", "M+0:15"]) {
    assert.equal(formatRule(parseRule(r)), r);
  }
  assert.equal(parseRule("20th of next month"), null);
  assert.equal(parseRule("M+1:32"), null);
  assert.equal(describeRule("M+1:20"), "20th of the month after the period ends");
  assert.equal(describeRule("M+9:31"), "Last day of the 9th month after the period ends");
  assert.equal(describeRule(""), "Set manually");
  assert.equal(dueDateFor(parseRule("M+1:31"), "2027-01-31"), "2027-02-28");
});

// The seeded defaults (spec Section 5), checked against the dates in the spec.
test("seeded due dates match the spec", () => {
  assert.equal(dues(type("monthly", "M+1:11"), 2026)["Nov-2026"], "2026-12-11"); // GSTR-1
  assert.equal(dues(type("quarterly", "M+1:13"), 2026)["Q3 FY 2026-27"], "2027-01-13"); // GSTR-1 QRMP
  assert.equal(dues(type("monthly", "M+1:20"), 2026)["Nov-2026"], "2026-12-20"); // GSTR-3B
  assert.equal(dues(type("quarterly", "M+1:22"), 2026)["Q4 FY 2026-27"], "2027-04-22"); // GSTR-3B QRMP
  const pmt = dues(type("monthly", "M+1:25; skip=quarter-end"), 2026); // PMT-06
  assert.equal(pmt["Oct-2026"], "2026-11-25");
  assert.equal(pmt["Dec-2026"], undefined);
  assert.equal(Object.keys(pmt).length, 8);
  assert.equal(dues(type("annual", "M+9:31"), 2025)["FY 2025-26"], "2026-12-31"); // GSTR-9
  assert.deepEqual(Object.values(dues(type("quarterly", "M+1:18"), 2026)), [
    "2026-07-18", "2026-10-18", "2027-01-18", "2027-04-18",
  ]); // CMP-08
  assert.equal(dues(type("annual", "M+3:30"), 2025)["FY 2025-26"], "2026-06-30"); // GSTR-4
  const tds = dues(type("monthly", "M+1:7; Mar=M+1:30"), 2026); // TDS payment
  assert.equal(tds["Nov-2026"], "2026-12-07");
  assert.equal(tds["Mar-2027"], "2027-04-30");
  assert.deepEqual(Object.values(dues(type("quarterly", "M+1:31; Mar=M+2:31"), 2026)), [
    "2026-07-31", "2026-10-31", "2027-01-31", "2027-05-31",
  ]); // TDS return
  assert.deepEqual(Object.values(dues(type("quarterly", "M+1:15; Mar=M+2:15"), 2026)), [
    "2026-07-15", "2026-10-15", "2027-01-15", "2027-05-15",
  ]); // TCS return
  assert.deepEqual(Object.values(dues(type("quarterly", "M+0:15"), 2026)), [
    "2026-06-15", "2026-09-15", "2026-12-15", "2027-03-15",
  ]); // Advance tax
  assert.deepEqual(dues(type("annual", "M+4:31", "AY"), 2026), { "AY 2027-28": "2027-07-31" }); // ITR
  assert.equal(dues(type("annual", "M+6:30", "AY"), 2026)["AY 2027-28"], "2027-09-30"); // Tax audit
  assert.equal(dues(type("annual", "M+7:31", "AY"), 2026)["AY 2027-28"], "2027-10-31"); // ITR audit
  assert.equal(dues(type("monthly", "M+1:15"), 2026)["Feb-2027"], "2027-03-15"); // PF/ESI
  assert.deepEqual(calendarForFy(type("one-time", null), 2026), []);
});

test("mapping start period and checks", () => {
  assert.equal(defaultStartPeriod(type("monthly", "M+1:20"), "2026-12-05"), "Nov-2026");
  assert.equal(defaultStartPeriod(type("monthly", "M+1:20"), "2026-12-21"), "Dec-2026");
  assert.equal(defaultStartPeriod(type("annual", "M+4:31", "AY"), "2026-12-05"), "AY 2027-28");
  // MGT-7 of FY 2025-26 was due on 29-11-2026 but is extended to 31-01-2027
  assert.equal(defaultStartPeriod(type("annual", "M+8:29"), "2027-01-01"), "FY 2026-27");
  assert.equal(defaultStartPeriod(type("annual", "M+8:29"), "2027-01-01", new Set(["FY 2025-26"])), "FY 2025-26");
  assert.equal(checkMappingPeriods(type("monthly"), "Nov-2026", ""), null);
  assert.match(checkMappingPeriods(type("monthly"), "Q3 FY 2026-27", ""), /not a valid monthly/);
  assert.match(checkMappingPeriods(type("monthly"), "Nov-2026", "Oct-2026"), /before/);
  assert.match(checkMappingPeriods(type("annual", null, "AY"), "FY 2026-27", ""), /not a valid AY/);
  assert.match(checkMappingPeriods(type("one-time"), "", ""), /one-time/);
});
