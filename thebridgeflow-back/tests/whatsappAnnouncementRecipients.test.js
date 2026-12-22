import assert from "node:assert/strict";
import test from "node:test";
import { buildWhatsAppNewsRecipient } from "../services/whatsappAnnouncement.service.js";

const eligibleStudentIds = new Set(["student-1"]);
const noMessages = new Map();

function student(overrides = {}) {
  return {
    _id: "student-1",
    name: "Test Student",
    phone: "20 000 001",
    whatsappOptIn: true,
    whatsappOptOutAt: null,
    isVerified: true,
    isActive: true,
    ...overrides,
  };
}

test("news recipient is selectable only with valid number and active consent", () => {
  assert.deepEqual(
    buildWhatsAppNewsRecipient(student(), eligibleStudentIds, noMessages),
    {
      _id: "student-1",
      name: "Test Student",
      phone: "21620000001",
      eligible: true,
      ineligibleReason: null,
      messageStatus: null,
    },
  );
});

test("news recipient without consent is listed but cannot be selected", () => {
  const recipient = buildWhatsAppNewsRecipient(
    student({ whatsappOptIn: false }),
    new Set(),
    noMessages,
  );
  assert.equal(recipient.eligible, false);
  assert.equal(recipient.ineligibleReason, "consentRequired");
});

test("opted-out recipients cannot be selected", () => {
  const recipient = buildWhatsAppNewsRecipient(
    student({ whatsappOptOutAt: new Date() }),
    new Set(),
    noMessages,
  );
  assert.equal(recipient.eligible, false);
  assert.equal(recipient.ineligibleReason, "optedOut");
});

test("invalid numbers and existing news messages cannot be selected again", () => {
  const invalidPhone = buildWhatsAppNewsRecipient(
    student({ phone: "123" }),
    new Set(),
    noMessages,
  );
  const alreadyQueued = buildWhatsAppNewsRecipient(
    student(),
    eligibleStudentIds,
    new Map([["student-1", "sent"]]),
  );
  assert.equal(invalidPhone.ineligibleReason, "invalidPhone");
  assert.equal(alreadyQueued.eligible, false);
  assert.equal(alreadyQueued.ineligibleReason, "alreadyQueued");
  assert.equal(alreadyQueued.messageStatus, "sent");
});
