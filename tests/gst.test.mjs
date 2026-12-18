// Unit tests for clients with more than one GSTIN. Run with: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cleanGstinInfo,
  complianceForMessage,
  defaultMappingGstins,
  gstDueShift,
  gstSchemeFits,
  gstState,
  gstinName,
  gstinTitleSuffix,
} from "../src/lib/gst.ts";

const G24 = "24AAAFS1234K1Z5", G07 = "07AAAFS1234K1Z9", G27 = "27AAAFS1234K1Z1";

test("QRMP GSTR-3B: 22nd in Gujarat and Maharashtra, 24th in Delhi; other returns unchanged", () => {
  assert.equal(gstDueShift("GSTR3BQ", G24), 0);
  assert.equal(gstDueShift("GSTR3BQ", G27), 0);
  assert.equal(gstDueShift("GSTR3BQ", G07), 2);
  assert.equal(gstDueShift("GSTR3BQ", "38AAAFS1234K1Z1"), 2);
  assert.equal(gstDueShift("GSTR3B", G07), 0);
  assert.equal(gstDueShift("GSTR3BQ", null), 0);
});

test("scheme decides which GST returns fit", () => {
  assert.equal(gstSchemeFits("GSTR3B", "qrmp"), false);
  assert.equal(gstSchemeFits("GSTR3B", "monthly"), true);
  assert.equal(gstSchemeFits("PMT06", "monthly"), false);
  assert.equal(gstSchemeFits("GSTR3BQ", undefined), true);
  assert.equal(gstSchemeFits("GSTR9", "qrmp"), true);
  const info = { [G24]: { scheme: "qrmp" }, [G27]: { scheme: "monthly" } };
  assert.deepEqual(defaultMappingGstins("GSTR3B", [G24, G27, G07], info), [G27, G07]);
  assert.deepEqual(defaultMappingGstins("GSTR3BQ", [G27], info), [G27], "none fits: all");
});

test("names, titles and messages", () => {
  const info = { [G24]: { label: "Ahmedabad" } };
  assert.equal(gstinName(G24, info), "Ahmedabad");
  assert.equal(gstinName(G27, info), G27);
  assert.equal(gstinTitleSuffix(G24, [G24, G27], info), " – Ahmedabad");
  assert.equal(gstinTitleSuffix(G24, [G24], info), "", "one GSTIN: title as before");
  assert.equal(complianceForMessage("GSTR-3B (monthly)", G27, [G24, G27]), `GSTR-3B (monthly) of GSTIN ${G27}`);
  assert.equal(complianceForMessage("GSTR-3B (monthly)", G24, [G24]), "GSTR-3B (monthly)");
  assert.equal(gstState(G24), "Gujarat");
});

test("GSTIN details from the form are cleaned", () => {
  const raw = JSON.stringify({ [G24]: { label: "  Ahmedabad  ", scheme: "qrmp" }, [G27]: { scheme: "weekly", label: "" }, other: { label: "x" } });
  assert.deepEqual(cleanGstinInfo(raw, [G24, G27]), { [G24]: { label: "Ahmedabad", scheme: "qrmp" } });
  assert.deepEqual(cleanGstinInfo("not json", [G24]), {});
  assert.equal(cleanGstinInfo({ [G24]: { label: "x".repeat(60) } }, [G24])[G24].label.length, 40);
});
