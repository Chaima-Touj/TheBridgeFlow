import assert from "node:assert/strict";
import test from "node:test";
import { formatTunisianPhoneFromWhatsApp, normalizeWhatsAppPhone } from "./whatsappPhone.js";

test("normalizes Tunisian phone numbers to international digits without a plus", () => {
  assert.equal(normalizeWhatsAppPhone("12 345 678"), "21612345678");
  assert.equal(normalizeWhatsAppPhone("+216 12 345 678"), "21612345678");
  assert.equal(normalizeWhatsAppPhone("0021612345678"), "21612345678");
  assert.equal(formatTunisianPhoneFromWhatsApp("21612345678"), "+216 12 345 678");
});

test("rejects malformed, non-Tunisian, and non-string phone numbers", () => {
  assert.equal(normalizeWhatsAppPhone("1234567"), null);
  assert.equal(normalizeWhatsAppPhone("+33123456789"), null);
  assert.equal(normalizeWhatsAppPhone("216123456789"), null);
  assert.equal(normalizeWhatsAppPhone("21612abc678"), null);
  assert.equal(normalizeWhatsAppPhone("+216++12345678"), null);
  assert.equal(normalizeWhatsAppPhone(21612345678), null);
});
