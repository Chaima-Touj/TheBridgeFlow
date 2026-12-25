import assert from "node:assert/strict";
import test from "node:test";
import { buildWhatsAppConsentUpdate, PENDING_OPT_OUT_RESET, whatsappConsentStatus } from "./whatsappConsent.js";

test("records a fresh opt-in and clears any previous opt-out", () => {
  const now = new Date("2026-12-21T10:00:00Z");
  assert.deepEqual(buildWhatsAppConsentUpdate({
    optIn: true,
    optedOutAt: new Date("2026-12-20T10:00:00Z"),
    now,
  }), {
    whatsappOptIn: true,
    whatsappOptInAt: now,
    whatsappOptOutAt: null,
  });
});

test("preserves consent dates on unchanged preferences and records only real opt-outs", () => {
  const consentAt = new Date("2026-12-01T10:00:00Z");
  const optOutAt = new Date("2026-12-02T10:00:00Z");
  const now = new Date("2026-12-21T10:00:00Z");
  assert.deepEqual(buildWhatsAppConsentUpdate({
    optIn: true, wasOptedIn: true, optedInAt: consentAt, now,
  }), {
    whatsappOptIn: true, whatsappOptInAt: consentAt, whatsappOptOutAt: null,
  });
  assert.deepEqual(buildWhatsAppConsentUpdate({
    optIn: false, optedInAt: consentAt, optedOutAt: optOutAt, now,
  }), {
    whatsappOptIn: false, whatsappOptInAt: consentAt, whatsappOptOutAt: optOutAt, ...PENDING_OPT_OUT_RESET,
  });
  assert.deepEqual(buildWhatsAppConsentUpdate({
    optIn: false, wasOptedIn: true, optedInAt: consentAt, now,
  }), {
    whatsappOptIn: false, whatsappOptInAt: consentAt, whatsappOptOutAt: now, ...PENDING_OPT_OUT_RESET,
  });
});

test("an unchanged opt-in never clears a pending stop request", () => {
  const update = buildWhatsAppConsentUpdate({ optIn: true, wasOptedIn: true, optedInAt: new Date("2026-12-01T10:00:00Z") });
  assert.equal(Object.hasOwn(update, "whatsappOptOutPendingAt"), false);
});

test("derives the consent status shown to admins", () => {
  assert.equal(whatsappConsentStatus({ whatsappOptIn: true }), "subscribed");
  assert.equal(whatsappConsentStatus({ whatsappOptIn: true, whatsappOptOutPendingAt: new Date() }), "pending");
  assert.equal(whatsappConsentStatus({ whatsappOptIn: false, whatsappOptOutAt: new Date() }), "unsubscribed");
  assert.equal(whatsappConsentStatus(null), "unsubscribed");
});
