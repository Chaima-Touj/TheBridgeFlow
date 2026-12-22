import test from "node:test";
import assert from "node:assert/strict";
import { shouldShowWhatsAppOptInPrompt } from "./whatsappConsentPrompt.js";

test("shows the prompt to students who have not opted in or out", () => {
  assert.equal(shouldShowWhatsAppOptInPrompt({
    role: "étudiant",
    whatsappOptIn: false,
    whatsappOptOutAt: null,
  }), true);
});

test("shows the prompt for legacy students with no consent fields", () => {
  assert.equal(shouldShowWhatsAppOptInPrompt({ role: "étudiant" }), true);
});

test("does not prompt opted-in students, opted-out students, or other roles", () => {
  assert.equal(shouldShowWhatsAppOptInPrompt({
    role: "étudiant",
    whatsappOptIn: true,
  }), false);
  assert.equal(shouldShowWhatsAppOptInPrompt({
    role: "étudiant",
    whatsappOptOutAt: "2025-01-01",
  }), false);
  assert.equal(shouldShowWhatsAppOptInPrompt({
    role: "admin",
    whatsappOptIn: false,
  }), false);
});
