import assert from "node:assert/strict";
import test from "node:test";
import {
  formatWhatsAppPhone,
  normalizeWhatsAppStatusFilter,
  pageCount,
  whatsappConsentSourceKey,
  whatsappErrorLabelKey,
  whatsappMessageStatusKey,
} from "./whatsappDisplay.js";

test("shows every Tunisian number as +216 XX XXX XXX, whatever the stored format", () => {
  for (const value of ["21622345678", "+216 22 345 678", "22345678", "00216 22 345 678", "216-22-345-678", "(216) 22 345 678", "22 345 678"]) {
    assert.equal(formatWhatsAppPhone(value), "+216 22 345 678", value);
  }
});

test("keeps an unknown format as typed and shows a dash when empty", () => {
  assert.equal(formatWhatsAppPhone("+33 6 12 34 56 78"), "+33 6 12 34 56 78");
  assert.equal(formatWhatsAppPhone(""), "—");
  assert.equal(formatWhatsAppPhone(null), "—");
});

test("gives a readable label to the common Meta failures", () => {
  assert.equal(whatsappErrorLabelKey("131026"), "notOnWhatsApp");
  assert.equal(whatsappErrorLabelKey("131049"), "marketingLimit");
  assert.equal(whatsappErrorLabelKey("131050"), "stoppedMarketing");
  assert.equal(whatsappErrorLabelKey("SEND_INTERRUPTED"), "interrupted");
  assert.equal(whatsappErrorLabelKey("TIMEOUT"), "timeout");
  assert.equal(whatsappErrorLabelKey("HTTP_503"), "metaServer");
  assert.equal(whatsappErrorLabelKey("132099"), "template");
  assert.equal(whatsappErrorLabelKey("999999"), "unknown");
  assert.equal(whatsappErrorLabelKey(""), "");
});

test("reads the status filter from the URL safely", () => {
  assert.equal(normalizeWhatsAppStatusFilter("failed"), "failed");
  assert.equal(normalizeWhatsAppStatusFilter("read"), "read");
  assert.equal(normalizeWhatsAppStatusFilter("bogus"), "all");
  assert.equal(normalizeWhatsAppStatusFilter(null), "all");
});

test("shows a message being sent as waiting, and unknown history sources safely", () => {
  assert.equal(whatsappMessageStatusKey("sending"), "pending");
  assert.equal(whatsappMessageStatusKey("read"), "read");
  assert.equal(whatsappConsentSourceKey("timeout"), "timeout");
  assert.equal(whatsappConsentSourceKey("other"), "unknown");
});

test("counts pages", () => {
  assert.equal(pageCount(0, 50), 1);
  assert.equal(pageCount(50, 50), 1);
  assert.equal(pageCount(51, 50), 2);
});
