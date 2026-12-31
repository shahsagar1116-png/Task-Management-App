// Unit tests for follow-up messages and WhatsApp links. Run with: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  documentsList,
  isEmail,
  renderTemplate,
  textToHtml,
  unknownFields,
  whatsappNumber,
  whatsappUrl,
} from "../src/lib/followups.ts";

const data = {
  client_name: "Shah Traders",
  compliance: "GSTR-3B (monthly)",
  period: "Nov-2026",
  due_date: "2026-12-20",
  documents: ["Sales register", " Purchase register "],
  firm_name: "SBS & Associates",
};

test("template fields are filled", () => {
  const out = renderTemplate("Dear {client_name}, {compliance} {period} due {due_date}:\n{documents}\n{firm_name} {Contact_Person}", data);
  assert.equal(
    out,
    "Dear Shah Traders, GSTR-3B (monthly) Nov-2026 due 20-12-2026:\n1. Sales register\n2. Purchase register\nSBS & Associates Shah Traders",
  );
  assert.equal(renderTemplate("Hi {clientname}", data), "Hi {clientname}"); // unknown left as is
  assert.deepEqual(unknownFields("{client_name} {clientname} {period} {foo}"), ["clientname", "foo"]);
});

test("no pending documents", () => {
  assert.match(documentsList([], "en"), /all documents received/);
  assert.match(documentsList([" "], "gu"), /દસ્તાવેજો/);
});

test("Gujarati template", () => {
  const out = renderTemplate("નમસ્તે {client_name}, છેલ્લી તારીખ {due_date}", data, "gu");
  assert.equal(out, "નમસ્તે Shah Traders, છેલ્લી તારીખ 20-12-2026");
});

test("WhatsApp number and link", () => {
  assert.equal(whatsappNumber("98250 12345"), "919825012345");
  assert.equal(whatsappNumber("+91-98250-12345"), "919825012345");
  assert.equal(whatsappNumber("09825012345"), "919825012345");
  assert.equal(whatsappNumber("+17325550123"), "17325550123"); // US: no 91 in front
  assert.equal(whatsappNumber("+6581234567"), "6581234567");
  assert.equal(whatsappNumber("12345"), null);
  assert.equal(whatsappNumber(null), null);
  assert.equal(whatsappUrl("919825012345", "Hi & bye\n1. GST"), "https://wa.me/919825012345?text=Hi%20%26%20bye%0A1.%20GST");
});

test("email helpers", () => {
  assert.equal(isEmail("a@b.in"), true);
  assert.equal(isEmail("a@b"), false);
  assert.equal(isEmail("a@b.in, c@d.in"), false);
  assert.equal(textToHtml("<b>\nx").includes("&lt;b&gt;<br>x"), true);
});
