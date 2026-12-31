// Unit tests for client checks (PAN, GSTIN, mobile, Excel headings).
// Run with: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { NO_TAG, nextSort, parseClientSort, sortClients, checkClient, cleanTag, gstinCheckChar, isValidGstin, matchHeader, matchTagSpelling, nextClientCode, normalizeMobile, normalizePhone, parseTags } from "../src/lib/clients.ts";

const staff = [
  { id: "u1", name: "Vidhi", email: "vidhi@firm.in", role: "staff" },
  { id: "u2", name: "Raj", email: "raj1@firm.in", role: "staff" },
  { id: "u3", name: "Raj", email: "raj2@firm.in", role: "manager" },
];
const g = (first14) => first14 + gstinCheckChar(first14);

test("GSTIN check digit", () => {
  // Published example GSTIN with a known check digit.
  assert.equal(isValidGstin("27AAPFU0939F1ZV"), true);
  assert.equal(isValidGstin("27AAPFU0939F1ZW"), false);
  assert.equal(isValidGstin("27AAPFU0939F1Z"), false);
});

test("good client passes and is cleaned up", () => {
  const r = checkClient(
    { name: "  Shah  Traders ", pan: "aaafs1234k", gstins: `${g("24AAAFS1234K1Z").toLowerCase()}, ${g("27AAAFS1234K1Z")}`, mobile: "+91 98250 12345", staff: "vidhi@firm.in" },
    staff,
  );
  assert.deepEqual(r.errors, []);
  assert.equal(r.record.name, "Shah Traders");
  assert.equal(r.record.pan, "AAAFS1234K");
  assert.equal(r.record.gstins.length, 2);
  assert.equal(r.record.type, "firm"); // read from the PAN
  assert.equal(r.record.mobile, "9825012345");
  assert.equal(r.record.whatsapp_number, "9825012345"); // defaults to mobile
  assert.equal(r.record.default_staff_id, "u1");
  assert.equal(r.record.active, true);
});

test("bad PAN and GSTIN give row errors", () => {
  const r = checkClient({ name: "X", pan: "ABCDE1234", gstins: "24ABCDE1234F1Z" }, staff);
  assert.equal(r.errors.length, 2);
  assert.match(r.errors[0], /PAN/);
  assert.match(r.errors[1], /GSTIN/);
  const typo = checkClient({ name: "X", gstins: "27AAPFU0939F1ZW" }, staff);
  assert.match(typo.errors[0], /wrong last character/);
});

test("missing name, unknown staff, ambiguous staff, bad type", () => {
  assert.match(checkClient({}, staff).errors[0], /name is missing/);
  assert.match(checkClient({ name: "X", staff: "Nobody" }, staff).errors[0], /not a user/);
  assert.match(checkClient({ name: "X", staff: "raj" }, staff).errors[0], /More than one/);
  assert.match(checkClient({ name: "X", type: "Club" }, staff).errors[0], /not known/);
  assert.equal(checkClient({ name: "X", type: "Pvt Ltd" }, staff).record.type, "company");
});

test("reviewer: a partner or manager, by name or email", () => {
  const team = [...staff, { id: "u4", name: "Sagar", email: "sagar@firm.in", role: "partner" }];
  const ok = checkClient({ name: "X", type: "Firm", staff: "Vidhi", reviewer: " sagar " }, team);
  assert.deepEqual([ok.errors, ok.warnings], [[], []]);
  assert.equal(ok.record.default_reviewer_id, "u4");
  assert.equal(checkClient({ name: "X", reviewer: "raj2@firm.in" }, team).record.default_reviewer_id, "u3");
  assert.equal(checkClient({ name: "X" }, team).record.default_reviewer_id, null);
  assert.match(checkClient({ name: "X", reviewer: "Vidhi" }, team).errors[0], /Staff role/);
  assert.match(checkClient({ name: "X", reviewer: "Nobody" }, team).errors[0], /Reviewer "Nobody" is not a user/);
  assert.match(checkClient({ name: "X", type: "Firm", staff: "Sagar", reviewer: "Sagar" }, team).warnings[0], /both/);
  assert.equal(matchHeader("Reviewer"), "reviewer");
});

test("warnings do not block saving", () => {
  const r = checkClient({ name: "X", type: "Company", pan: "AAAFS1234K", gstins: g("24AAAPS9999K1Z") }, staff);
  assert.deepEqual(r.errors, []);
  assert.equal(r.warnings.length, 2);
});

test("mobile numbers", () => {
  assert.equal(normalizeMobile("09825012345"), "9825012345");
  assert.equal(normalizeMobile("919825012345"), "9825012345");
  assert.equal(normalizeMobile("12345"), null);
});

test("client numbers: Indian as 10 digits, foreign with + and country code", () => {
  for (const t of ["9825012345", "+91 98250 12345", "09825012345", "00919825012345"]) assert.equal(normalizePhone(t), "9825012345", t);
  for (const t of ["17325550123", "+1 (732) 555-0123", "0017325550123", "1-732-555-0123"]) assert.equal(normalizePhone(t), "+17325550123", t);
  assert.equal(normalizePhone("+44 7911 123456"), "+447911123456");
  assert.equal(normalizePhone("+971 50 123 4567"), "+971501234567");
  assert.equal(normalizePhone("+65 8123 4567"), "+6581234567");
  for (const t of ["12345", "2125550123", "+91 12345 67890", "+1 732 555", "11234567890", "447911123456", "+1732555012a"]) assert.equal(normalizePhone(t), null, t);
  const r = checkClient({ name: "X", type: "AOP", mobile: "17325550123" }, staff);
  assert.deepEqual([r.errors, r.warnings], [[], []]);
  assert.equal(r.record.whatsapp_number, "+17325550123");
  assert.match(checkClient({ name: "X", mobile: "2125550123" }, staff).errors[0], /country code/);
});

test("AOP type, by name or from the PAN", () => {
  assert.equal(checkClient({ name: "X", type: "aop" }, staff).record.type, "aop");
  assert.equal(checkClient({ name: "X", type: "Association of Persons" }, staff).record.type, "aop");
  assert.equal(checkClient({ name: "X", pan: "AAAAS1234K" }, staff).record.type, "aop");
});

test("Excel headings and client codes", () => {
  assert.equal(matchHeader("Client name*"), "name");
  assert.equal(matchHeader("GST No."), "gstins");
  assert.equal(matchHeader("Something else"), null);
  const next = nextClientCode(["C0009", "X12", null, "c0011"]);
  assert.equal(next(), "C0012");
  assert.equal(next(), "C0013");
  const sbs = nextClientCode(["SBS007", "C0099", "sbs010", "SBSX1"], { prefix: "SBS", digits: 3 });
  assert.equal(sbs(), "SBS011");
  assert.equal(nextClientCode([], { prefix: "SBS/", digits: 3 })(), "SBS/001");
});

test("import: GSTIN short names and Monthly / QRMP, one per GSTIN in order", () => {
  const g1 = g("24AAAFS1234K1Z"), g2 = g("27AAAFS1234K1Z"), g3 = g("07AAAFS1234K1Z");
  const r = checkClient({ name: "X", pan: "AAAFS1234K", gstins: `${g1}, ${g2}, ${g3}`, gstin_names: "Ahmedabad, , Delhi", gstin_schemes: "Monthly, quarterly" }, staff);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.record.gstin_info, { [g1]: { label: "Ahmedabad", scheme: "monthly" }, [g2]: { scheme: "qrmp" }, [g3]: { label: "Delhi" } });
  const bad = checkClient({ name: "X", gstins: g1, gstin_names: "A, B", gstin_schemes: "weekly" }, staff);
  assert.equal(bad.errors.length, 2);
  assert.equal(checkClient({ name: "X", gstins: g1 }, staff).record.gstin_info[g1], undefined);
  for (const word of ["Composition", "composite", "Composition Scheme"]) {
    assert.equal(checkClient({ name: "X", gstins: g1, gstin_schemes: word }, staff).record.gstin_info[g1].scheme, "composition");
  }
  assert.equal(matchHeader("GSTIN short names"), "gstin_names");
  assert.equal(matchHeader("GST filing"), "gstin_schemes");
});

test("tags: several per client, tidied, no repeats", () => {
  assert.deepEqual(parseTags("ITR only, Family  returns; itr ONLY\nNRI").tags, ["ITR only", "Family returns", "NRI"]);
  assert.deepEqual(parseTags("").tags, []);
  assert.equal(cleanTag(' {Shah "family"} '), "Shah family");
  assert.equal(parseTags("x".repeat(31)).errors.length, 1);
  assert.equal(parseTags(Array.from({ length: 11 }, (_, i) => `T${i}`).join(",")).errors.length, 1);
  const r = checkClient({ name: "X", tags: "ITR only, Family returns" }, staff);
  assert.deepEqual(r.record.tags, ["ITR only", "Family returns"]);
  assert.deepEqual(checkClient({ name: "X" }, staff).record.tags, []);
  assert.deepEqual(matchTagSpelling(["itr only", "New"], ["ITR only"]), ["ITR only", "New"]);
  assert.equal(matchHeader("Tags"), "tags");
  assert.equal(matchHeader("Group"), "tags");
});

test("an LLP's PAN has F as 4th letter, so no warning", () => {
  assert.deepEqual(checkClient({ name: "Mehta LLP", type: "LLP", pan: "AAEFM1234K" }, staff).warnings, []);
  assert.equal(checkClient({ name: "Mehta", type: "Company", pan: "AAEFM1234K" }, staff).warnings.length, 1);
});

test("sorting clients by code and name", () => {
  const list = [
    { id: "1", name: "beta", code: "SBS010" },
    { id: "2", name: "Alpha", code: null },
    { id: "3", name: "Gamma", code: "SBS1000" },
    { id: "4", name: "Delta", code: "SBS009" },
  ];
  const ids = (s) => sortClients(list, s).map((c) => c.id).join("");
  assert.equal(ids("name"), "2143");
  assert.equal(ids("-name"), "3412");
  assert.equal(ids("code"), "4132"); // no code comes last
  assert.equal(ids("-code"), "3142");
  assert.equal(list[0].id, "1"); // the list itself is not changed
  assert.equal(nextSort("name", "name"), "-name");
  assert.equal(nextSort("-name", "name"), "name");
  assert.equal(nextSort("name", "code"), "code");
  assert.equal(parseClientSort("toString"), "name");
  assert.notEqual(cleanTag(NO_TAG), NO_TAG); // can never be a real tag
});
