import assert from "node:assert/strict";
import test from "node:test";
import { formatTunisianPhoneFromWhatsApp, normalizeWhatsAppPhone } from "./whatsappPhone.js";

test("normalizes Tunisian phone numbers to international digits without a plus", () => {
  assert.equal(normalizeWhatsAppPhone("22 345 678"), "21622345678");
  assert.equal(normalizeWhatsAppPhone("+216 22 345 678"), "21622345678");
  assert.equal(normalizeWhatsAppPhone("0021622345678"), "21622345678");
  assert.equal(formatTunisianPhoneFromWhatsApp("21622345678"), "+216 22 345 678");
});

test("rejects malformed, non-Tunisian, and non-string phone numbers", () => {
  assert.equal(normalizeWhatsAppPhone("1234567"), null);
  assert.equal(normalizeWhatsAppPhone("+33123456789"), null);
  assert.equal(normalizeWhatsAppPhone("216223456789"), null);
  assert.equal(normalizeWhatsAppPhone("21612abc678"), null);
  assert.equal(normalizeWhatsAppPhone("+216++22345678"), null);
  assert.equal(normalizeWhatsAppPhone(21622345678), null);
});

test("only accepts Tunisian mobile prefixes for WhatsApp", () => {
  for (const prefix of ["2", "3", "4", "5", "9"]) {
    assert.equal(normalizeWhatsAppPhone(`216${prefix}1234567`), `216${prefix}1234567`);
  }
  for (const number of ["21671234567", "21681234567", "21611234567", "71 234 567"]) {
    assert.equal(normalizeWhatsAppPhone(number), null, number);
  }
});

test("matches a stored phone whatever format the account saved", async () => {
  const { storedPhoneMatcher } = await import("./whatsappPhone.js");
  const matcher = storedPhoneMatcher("21622345678");
  // Tous les formats que l'envoi accepte, y compris avec espaces insécables.
  for (const stored of [
    "+216 22 345 678", "22345678", "22 345 678", "216-22-345-678", "+21622345678", "0021622345678", " 22.345.678 ",
    "00 216 22 345 678", "+ 216 22 345 678", "(216) 22 345 678", "2 16 22 345 678", "216 (22) 345.678",
    "22\u00a0345\u00a0678", "+216\u202f22\u202f345\u202f678",
  ]) {
    assert.equal(matcher.test(stored), true, stored);
    assert.equal(normalizeWhatsAppPhone(stored), "21622345678", stored);
  }
  for (const stored of ["+216 22 345 679", "122345678", "22345678 9", "+216 22 345 6789", "+33 22 345 678", "+22345678", "x22345678"]) {
    assert.equal(matcher.test(stored), false, stored);
  }
  assert.equal(storedPhoneMatcher("21671234567"), null);
  // Le motif part tel quel vers MongoDB (PCRE) : aucune séquence \u, que le
  // moteur de MongoDB ne comprend pas.
  assert.doesNotMatch(matcher.source, /\\u/);
});
