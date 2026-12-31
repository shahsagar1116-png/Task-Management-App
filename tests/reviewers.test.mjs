import test from "node:test";
import assert from "node:assert/strict";
import { canReview, currentReviewers } from "../src/lib/reviewers.ts";

test("only active partners and managers review", () => {
  assert.equal(canReview({ role: "manager", active: true }), true);
  assert.equal(canReview({ role: "partner", active: false }), false);
  assert.equal(canReview({ role: "staff", active: true }), false);
});

test("a compliance without its own reviewer goes to the client's reviewer", () => {
  const c = {
    staff: "roshan",
    reviewer: "vidhi",
    maps: [
      { type: "accounts", staff: "roshan", reviewer: null },
      { type: "gstr1", staff: "vidhi", reviewer: "sagar" },
      { type: "gstr3b", staff: "vidhi", reviewer: "sagar" },
    ],
  };
  assert.deepEqual(currentReviewers(c, new Set(["accounts", "gstr1", "gstr3b"])), [
    { staff: "roshan", reviewer: "vidhi", types: ["accounts"] },
    { staff: "vidhi", reviewer: "sagar", types: ["gstr1", "gstr3b"] },
  ]);
  assert.deepEqual(currentReviewers(c, new Set(["itr"])), []);
});
