// Unit tests for the client mix. Run with: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildClientMix, share } from "../src/lib/client-mix.ts";

const client = (id, name, type) => ({ id, name, code: null, type });
const type = (id, category) => ({ id, code: id, name: id, category });

const mix = buildClientMix({
  clients: [client("a", "Zeta", "company"), client("b", "alpha", "individual"), client("c", "Mid", "company"), client("d", "Blank", null)],
  compliances: [type("GSTR1", "GST"), type("GSTR3B", "GST"), type("ITR", "Income Tax"), type("AOC4", "ROC")],
  mappings: [
    { client_id: "a", compliance_type_id: "GSTR1" },
    { client_id: "a", compliance_type_id: "GSTR3B" },
    { client_id: "c", compliance_type_id: "GSTR3B" },
    { client_id: "b", compliance_type_id: "ITR" },
    { client_id: "gone", compliance_type_id: "ITR" }, // inactive or archived client
    { client_id: "d", compliance_type_id: "old" }, // archived compliance type
  ],
  categoryOrder: ["GST", "Income Tax", "ROC"],
});

test("client mix: types, largest first, blank type last", () => {
  assert.deepEqual(mix.types, [
    { type: "company", clients: ["c", "a"] },
    { type: "individual", clients: ["b"] },
    { type: "none", clients: ["d"] },
  ]);
});

test("client mix: a client counts once per kind of work", () => {
  assert.deepEqual(mix.categories.map((c) => [c.category, c.all]), [["GST", ["c", "a"]], ["Income Tax", ["b"]]]);
  assert.deepEqual(mix.categories[0].compliances.map((r) => [r.code, r.byType]), [
    ["GSTR3B", { company: ["c", "a"] }],
    ["GSTR1", { company: ["a"] }],
  ]);
});

test("client mix: clients without work and unused compliances", () => {
  assert.deepEqual(mix.unmapped.all, ["d"]);
  assert.deepEqual(mix.unused.map((t) => t.code), ["AOC4"]);
});

test("client mix: share text", () => {
  assert.equal(share(1, 3), "33%");
  assert.equal(share(1, 400), "<1%");
  assert.equal(share(0, 0), "0%");
});
