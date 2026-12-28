import test from "node:test";
import assert from "node:assert/strict";
import { testAddress } from "../src/lib/email-mode.ts";

const testTo = "partner@firm.test";
const teamLiveFrom = "2027-01-01";

test("team emails go live on the set day, client emails stay in test mode", () => {
  assert.equal(testAddress("team", { testTo, teamLiveFrom, today: "2026-12-31" }), testTo);
  assert.equal(testAddress("team", { testTo, teamLiveFrom, today: "2027-01-01" }), null);
  assert.equal(testAddress("team", { testTo, teamLiveFrom, today: "2027-02-15" }), null);
  assert.equal(testAddress("client", { testTo, teamLiveFrom, today: "2026-12-31" }), testTo);
  assert.equal(testAddress("client", { testTo, teamLiveFrom, today: "2027-02-15" }), testTo);
});

test("a missing or mistyped date keeps the team in test mode", () => {
  for (const bad of [undefined, "", "01-01-2027", "yes"]) {
    assert.equal(testAddress("team", { testTo, teamLiveFrom: bad, today: "2027-02-15" }), testTo);
  }
});

test("without a test address everyone gets their own email", () => {
  for (const audience of ["team", "client"]) {
    assert.equal(testAddress(audience, { testTo: " ", today: "2026-12-31" }), null);
  }
});
