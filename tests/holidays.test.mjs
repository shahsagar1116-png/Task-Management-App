// Unit tests for office holidays. Run with: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { holidayDays, holidayOn, weekdayName } from "../src/lib/holidays.ts";

test("Sundays and listed days are holidays", () => {
  const names = new Map([["2027-01-26", "Republic Day"], ["2027-08-15", "Independence Day"]]);
  assert.equal(holidayOn("2027-01-26", names), "Republic Day");
  assert.equal(holidayOn("2027-08-15", names), "Independence Day"); // a Sunday keeps the holiday's name
  assert.equal(holidayOn("2027-01-03", names), "Sunday");
  assert.equal(holidayOn("2027-01-04", names), null);
  assert.equal(weekdayName("2027-01-26"), "Tuesday");
});

test("a stretch of days is filled in, both ends included", () => {
  assert.deepEqual(holidayDays("2027-10-30", "2027-11-01"), { days: ["2027-10-30", "2027-10-31", "2027-11-01"] });
  assert.deepEqual(holidayDays("2027-01-26", ""), { days: ["2027-01-26"] });
  assert.ok("error" in holidayDays("", ""));
  assert.ok("error" in holidayDays("2027-02-30", ""));
  assert.ok("error" in holidayDays("2027-01-26", "2027-01-25"));
  assert.ok("error" in holidayDays("2027-01-01", "2027-12-31"));
});
