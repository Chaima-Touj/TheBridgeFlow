import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import Notification from "../models/notification.model.js";
import PfePackRegistration from "../models/pfePackRegistration.model.js";
import emailService from "../services/email.service.js";
import { processPfePackCallbacks } from "../services/pfePackCallback.service.js";

const adminId = new mongoose.Types.ObjectId();
const registrationId = new mongoose.Types.ObjectId();
const callbackAt = new Date(Date.now() - 60_000);
const dueRegistration = {
  _id: registrationId,
  fullName: "Amel Ben Ali",
  program: "summer-camp",
  callbackAt,
  callbackNote: "Rappeler après les cours",
  callbackAttempts: 1,
  callbackScheduledBy: { _id: adminId, name: "Admin", email: "admin@example.com" },
};

const stub = (target, key, value) => {
  const original = target[key];
  target[key] = value;
  return () => { target[key] = original; };
};
const query = (result) => ({ populate: () => query(result), lean: async () => result });

test("due callback sends an admin notification and email, then marks the reminder sent", async () => {
  const notifications = [];
  const emails = [];
  const updates = [];
  let claims = 0;
  const restore = [
    stub(PfePackRegistration, "findOneAndUpdate", () => query(claims++ === 0 ? dueRegistration : null)),
    stub(PfePackRegistration, "updateOne", async (...args) => { updates.push(args); }),
    stub(Notification, "exists", async () => null),
    stub(Notification, "create", async (document) => { notifications.push(document); }),
    stub(emailService, "sendPfePackCallbackReminder", async (email, data) => {
      emails.push({ email, data });
      return { success: true };
    }),
  ];
  try {
    await processPfePackCallbacks();
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0].userId, adminId);
    assert.equal(notifications[0].i18n.key, "pfePackCallbackReminder");
    assert.equal(notifications[0].i18n.params.registrationId, String(registrationId));
    assert.equal(notifications[0].i18n.params.program, "summer-camp");
    assert.equal(notifications[0].i18n.params.callbackAt, callbackAt.toISOString());
    assert.equal(notifications[0].link, "/dashboard/admin/pack-pfe?program=summer-camp");
    assert.equal(emails[0].email, "admin@example.com");
    assert.equal(emails[0].data.note, "Rappeler après les cours");
    assert.equal(updates[0][1].$set.callbackSentAt instanceof Date, true);
    assert.equal("callbackClaimedAt" in updates[0][1].$unset, true);
  } finally {
    restore.reverse().forEach((restoreMethod) => restoreMethod());
  }
});

test("a failed email is logged for retry without marking the callback as sent", async () => {
  const updates = [];
  let claims = 0;
  const restore = [
    stub(PfePackRegistration, "findOneAndUpdate", () => query(claims++ === 0 ? dueRegistration : null)),
    stub(PfePackRegistration, "updateOne", async (...args) => { updates.push(args); }),
    stub(Notification, "exists", async () => null),
    stub(Notification, "create", async () => ({})),
    stub(emailService, "sendPfePackCallbackReminder", async () => ({ success: false, error: "SMTP unavailable" })),
  ];
  const originalError = console.error;
  console.error = () => {};
  try {
    await processPfePackCallbacks();
    assert.equal(updates.length, 1);
    assert.ok(updates[0][1].$set.callbackNextAttemptAt instanceof Date);
    assert.equal("callbackClaimedAt" in updates[0][1].$unset, true);
    assert.equal("callbackSentAt" in updates[0][1].$set, false);
  } finally {
    console.error = originalError;
    restore.reverse().forEach((restoreMethod) => restoreMethod());
  }
});
