// Unit tests for clients with more than one GSTIN. Run with: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cleanGstinInfo,
  complianceForMessage,
  defaultMappingGstins,
  gstCompositionFits,
  gstDueShift,
  gstFitsClient,
  gstMappingView,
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

test("composition: CMP-08 and GSTR-4 only, never mixed with the regular returns", () => {
  for (const c of ["GSTR1", "GSTR3B", "GSTR1Q", "GSTR3BQ", "PMT06", "GSTR9"]) assert.equal(gstSchemeFits(c, "composition"), false, c);
  for (const c of ["CMP08", "GSTR4"]) {
    assert.equal(gstSchemeFits(c, "composition"), true);
    for (const s of ["monthly", "qrmp", undefined]) assert.equal(gstSchemeFits(c, s), false, `${c} ${s}`);
  }
  assert.equal(gstCompositionFits("GSTR3B", undefined), true);
  assert.equal(gstSchemeFits("ITC04", "composition"), true, "a type added by the firm goes to all");
  const info = { [G24]: { scheme: "composition" }, [G27]: { scheme: "qrmp" } };
  assert.deepEqual(defaultMappingGstins("CMP08", [G24, G27, G07], info), [G24]);
  assert.deepEqual(defaultMappingGstins("GSTR3B", [G24, G27], info), [G27], "none fits: all, but not the composition one");
  assert.deepEqual(defaultMappingGstins("GSTR3B", [G24], info), []);
  assert.deepEqual(defaultMappingGstins("CMP08", [G27, G07], info), []);
  assert.equal(gstFitsClient("GSTR9", [G24], info), false);
  assert.equal(gstFitsClient("GSTR9", [G24, G27], info), true);
  assert.equal(gstFitsClient("CMP08", [], {}), false);
  assert.equal(gstFitsClient("GSTR3B", [], null), true);
  assert.deepEqual(cleanGstinInfo({ [G24]: { scheme: "composition" } }, [G24]), { [G24]: { scheme: "composition" } });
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

test("client's Compliances tab: returns that suit no GSTIN are unticked and marked", () => {
  const monthly = { [G24]: { scheme: "monthly" }, [G27]: { scheme: "monthly" } };
  const all = [G24, G27];
  for (const c of ["GSTR1Q", "GSTR3BQ", "PMT06"])
    assert.deepEqual(gstMappingView(c, all, monthly, null), { ticked: [], notForClient: true, note: "only for GSTINs set to QRMP" }, c);
  assert.deepEqual(gstMappingView("CMP08", all, monthly, null), { ticked: [], notForClient: true, note: "only for GSTINs set to Composition" });
  for (const c of ["GSTR1", "GSTR3B", "GSTR9"])
    assert.deepEqual(gstMappingView(c, all, monthly, null), { ticked: all, notForClient: false, note: null }, c);

  const mixed = { [G24]: { scheme: "qrmp" }, [G27]: { scheme: "monthly" } };
  assert.deepEqual(gstMappingView("GSTR3BQ", all, mixed, null), { ticked: [G24], notForClient: false, note: null });
  // GST filing not filled in: may be Monthly or QRMP, so neither is marked.
  assert.deepEqual(gstMappingView("GSTR3B", [G24], {}, null), { ticked: [G24], notForClient: false, note: null });
  assert.deepEqual(gstMappingView("GSTR3BQ", [G24], {}, null), { ticked: [G24], notForClient: false, note: null });
  assert.equal(gstMappingView("GSTR3B", [], {}, null).notForClient, false, "no GSTIN: not marked");
  assert.equal(gstMappingView("GSTR9", [G24], { [G24]: { scheme: "composition" } }, null).note, "not for composition GSTINs");
});

test("client's Compliances tab: a saved mapping keeps its GSTINs, with a note if one does not fit", () => {
  const monthly = { [G24]: { scheme: "monthly" }, [G27]: { scheme: "monthly" } };
  const saved = { active: true, end_period: null, gstins: [G27] };
  assert.deepEqual(gstMappingView("GSTR3BQ", [G24, G27], monthly, saved), { ticked: [G27], notForClient: false, note: "only for GSTINs set to QRMP" });
  assert.equal(gstMappingView("GSTR3BQ", [G24, G27], monthly, { ...saved, end_period: "Q3 FY 2026-27" }).note, null, "moved to monthly");
  assert.equal(gstMappingView("GSTR3B", [G24, G27], monthly, saved).note, null);
  assert.deepEqual(gstMappingView("GSTR3BQ", [G24, G27], monthly, { ...saved, active: false }).ticked, [], "switched off: not kept");
});
