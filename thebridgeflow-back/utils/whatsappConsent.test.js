import assert from "node:assert/strict";
import test from "node:test";
import { buildWhatsAppConsentUpdate } from "./whatsappConsent.js";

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
    whatsappOptIn: false, whatsappOptInAt: consentAt, whatsappOptOutAt: optOutAt,
  });
  assert.deepEqual(buildWhatsAppConsentUpdate({
    optIn: false, wasOptedIn: true, optedInAt: consentAt, now,
  }), {
    whatsappOptIn: false, whatsappOptInAt: consentAt, whatsappOptOutAt: now,
  });
});
