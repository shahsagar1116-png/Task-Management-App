import test from "node:test";
import assert from "node:assert/strict";
import { parseSteps, stepsText } from "../src/lib/steps.ts";

const ID = "11111111-1111-1111-1111-111111111111";

test("steps: trims, drops blank rows, keeps order and known ids", () => {
  const r = parseSteps(JSON.stringify([{ id: ID, name: " Bills  booking " }, { name: "" }, { id: "x", name: "Bank reco" }]));
  assert.deepEqual(r, { steps: [{ id: ID, name: "Bills booking" }, { name: "Bank reco" }], errors: [] });
  assert.deepEqual(parseSteps(undefined), { steps: [], errors: [] });
});

test("steps: same step twice, too long, too many, unreadable", () => {
  assert.match(parseSteps('[{"name":"Bank"},{"name":"bank"}]').errors[0], /twice/);
  assert.match(parseSteps(JSON.stringify([{ name: "x".repeat(101) }])).errors[0], /too long/);
  assert.match(parseSteps('[{"name":"a"},{"name":"b"}]', 1).errors[0], /At most 1/);
  assert.equal(parseSteps("{oops").errors.length, 1);
});

test("steps: progress text", () => {
  assert.equal(stepsText(4, 2), "2 of 4 done");
  assert.equal(stepsText(0, 0), null);
});
