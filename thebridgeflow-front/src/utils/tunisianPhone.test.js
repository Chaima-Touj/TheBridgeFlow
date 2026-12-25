import assert from "node:assert/strict";
import test from "node:test";
import { isPhoneEditAllowed, isValidTunisianPhone, normalizeTunisianPhone, tunisianMobileDigits } from "./tunisianPhone.js";

test("accepts every Tunisian mobile prefix and formats the number", () => {
  for (const prefix of ["2", "3", "4", "5", "9"]) {
    assert.equal(normalizeTunisianPhone(`${prefix}1234567`), `+216 ${prefix}1 234 567`);
  }
  assert.equal(normalizeTunisianPhone("+216 98 765 432"), "+216 98 765 432");
  assert.equal(normalizeTunisianPhone("  55 123 456 "), "+216 55 123 456");
});

test("accepts the country code and common separators in any form", () => {
  for (const value of ["21622345678", "0021622345678", "+21622345678", "216 22 345 678", "22-345-678", "22.345.678"]) {
    assert.equal(normalizeTunisianPhone(value), "+216 22 345 678", value);
  }
  assert.equal(tunisianMobileDigits("+216 22 345 678"), "22345678");
});

test("rejects landlines, special numbers and unassigned prefixes", () => {
  for (const number of ["71234567", "81234567", "01234567", "11234567", "61234567", "+216 71 234 567", "21671234567"]) {
    assert.equal(normalizeTunisianPhone(number), null, number);
    assert.equal(isValidTunisianPhone(number), false, number);
  }
});

test("keeps an empty value empty and rejects malformed or foreign input", () => {
  assert.equal(normalizeTunisianPhone(""), "");
  assert.equal(normalizeTunisianPhone("   "), "");
  for (const value of ["2234567", "223456789", "216223456789", "+22345678", "+33622345678", "0022345678", "+216++22345678", "22a45678"]) {
    assert.equal(normalizeTunisianPhone(value), null, value);
  }
  assert.equal(normalizeTunisianPhone(22345678), null);
});

test("a profile form keeps an old phone left as is, but only accepts a new phone if it is a valid mobile", () => {
  // Ancien numéro fixe enregistré avant la règle « mobile uniquement ».
  assert.equal(isPhoneEditAllowed("+216 71 234 567", "+216 71 234 567"), true);
  assert.equal(isPhoneEditAllowed(" +216 71 234 567 ", "+216 71 234 567"), true);
  assert.equal(isPhoneEditAllowed("+216 71 234 568", "+216 71 234 567"), false);
  assert.equal(isPhoneEditAllowed("22 345 678", "+216 71 234 567"), true);
  assert.equal(isPhoneEditAllowed("", "+216 71 234 567"), true);
  assert.equal(isPhoneEditAllowed(null, ""), true);
  assert.equal(isPhoneEditAllowed("71 234 567", ""), false);
});
