import Notification from "../models/notification.model.js";
import PfePackRegistration from "../models/pfePackRegistration.model.js";
import emailService from "./email.service.js";
import { notificationI18n } from "./notification.service.js";

const WORK_INTERVAL_MS = 60_000;
const CLAIM_LEASE_MS = 5 * 60_000;
const MAX_ATTEMPTS = 8;
const BATCH_SIZE = 100;
let workerTimer;
let workerRunning = false;

const retryDelay = (attempt) => Math.min(60 * 60_000, 60_000 * (2 ** Math.min(attempt, 6)));

async function sendDueCallbacks() {
  for (let index = 0; index < BATCH_SIZE; index += 1) {
    const claimTime = new Date();
    const staleClaimBefore = new Date(claimTime.getTime() - CLAIM_LEASE_MS);
    const registration = await PfePackRegistration.findOneAndUpdate(
      {
        status: "callback",
        callbackAt: { $lte: claimTime },
        callbackSentAt: null,
        $and: [
          { $or: [{ callbackNextAttemptAt: null }, { callbackNextAttemptAt: { $lte: claimTime } }] },
          { $or: [{ callbackClaimedAt: null }, { callbackClaimedAt: { $lt: staleClaimBefore } }] },
          { $or: [{ callbackAttempts: { $lt: MAX_ATTEMPTS } }, { callbackAttempts: null }] },
        ],
      },
      {
        $set: { callbackClaimedAt: claimTime },
        $inc: { callbackAttempts: 1 },
      },
      { new: true, sort: { callbackAt: 1, _id: 1 } },
    ).populate("callbackScheduledBy", "name email").lean();

    if (!registration) break;

    const admin = registration.callbackScheduledBy;
    const studentName = registration.fullName
      || [registration.firstName, registration.lastName].filter(Boolean).join(" ")
      || "Étudiant";
    const program = registration.program === "summer-camp" ? "summer-camp" : "pfe-pack";
    const link = `/dashboard/admin/pack-pfe?program=${program}`;

    try {
      if (!admin?._id || !admin.email) throw new Error("The callback scheduler no longer has an active email account.");
      const callbackAt = new Date(registration.callbackAt);
      const title = "Rappel étudiant à effectuer";
      const message = `Rappeler ${studentName} au sujet de sa demande Pack PFE / Summer Camp.`;
      const notificationExists = await Notification.exists({
        userId: admin._id,
        "i18n.key": "pfePackCallbackReminder",
        "i18n.params.registrationId": String(registration._id),
        "i18n.params.callbackAt": callbackAt.toISOString(),
      });
      if (!notificationExists) {
        await Notification.create({
          userId: admin._id,
          title,
          message,
          type: "warning",
          link,
          i18n: notificationI18n("pfePackCallbackReminder", {
            studentName,
            callbackAt,
            note: registration.callbackNote,
            program,
            registrationId: String(registration._id),
          }),
        });
      }

      const result = await emailService.sendPfePackCallbackReminder(admin.email, {
        adminName: admin.name,
        studentName,
        program,
        callbackAt,
        note: registration.callbackNote,
        link,
      });
      if (result?.success !== true) throw new Error(result?.error || "Email service did not confirm delivery.");

      await PfePackRegistration.updateOne(
        { _id: registration._id, callbackClaimedAt: claimTime },
        {
          $set: { callbackSentAt: new Date() },
          $unset: { callbackClaimedAt: 1, callbackNextAttemptAt: 1 },
        },
      );
    } catch (error) {
      const attempt = Number(registration.callbackAttempts) || 1;
      await PfePackRegistration.updateOne(
        { _id: registration._id, callbackClaimedAt: claimTime },
        {
          $set: { callbackNextAttemptAt: new Date(Date.now() + retryDelay(attempt)) },
          $unset: { callbackClaimedAt: 1 },
        },
      );
      console.error("[pfe-pack-callback] Failed to send scheduled reminder", {
        registrationId: String(registration._id),
        adminId: admin?._id ? String(admin._id) : null,
        attempt,
        message: error.message,
      });
    }
  }
}

export async function processPfePackCallbacks() {
  if (workerRunning) return;
  workerRunning = true;
  try {
    await sendDueCallbacks();
  } catch (error) {
    console.error("[pfe-pack-callback] Callback worker failed", { message: error.message });
  } finally {
    workerRunning = false;
  }
}

export function startPfePackCallbackWorker() {
  if (workerTimer) return;
  void processPfePackCallbacks();
  workerTimer = setInterval(() => void processPfePackCallbacks(), WORK_INTERVAL_MS);
  workerTimer.unref?.();
}
