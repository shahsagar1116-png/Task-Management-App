import test from "node:test";
import assert from "node:assert/strict";
import { canReview } from "../src/lib/reviewers.ts";

test("only active partners and managers review", () => {
  assert.equal(canReview({ role: "manager", active: true }), true);
  assert.equal(canReview({ role: "partner", active: false }), false);
  assert.equal(canReview({ role: "staff", active: true }), false);
});
