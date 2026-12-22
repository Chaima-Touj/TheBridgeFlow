import News from "../models/news.model.js";
import User from "../models/users.model.js";
import WhatsAppIncoming from "../models/whatsappIncoming.model.js";
import WhatsAppMessage from "../models/whatsappMessage.model.js";
import WhatsAppRateLimit from "../models/whatsappRateLimit.model.js";
import WhatsAppWebhookEvent from "../models/whatsappWebhookEvent.model.js";
import { formatTunisianPhoneFromWhatsApp, normalizeWhatsAppPhone } from "../utils/whatsappPhone.js";
import { buildWhatsAppTemplatePayload } from "../utils/whatsappPayload.js";
import { processWhatsAppWebhookPayload, getWebhookEventKey } from "../utils/whatsappWebhook.js";

const SEND_INTERVAL_MS = 50;
const MAX_ATTEMPTS = 8;
const CAMPAIGN_BATCH_SIZE = 250;
const WORK_BATCH_SIZE = 50;
const WORK_INTERVAL_MS = 1_000;
const CLAIM_LEASE_MS = 5 * 60_000;
const MAX_BACKOFF_MS = 60 * 60_000;

let workerTimer;
let workerRunning = false;
let webhookTimer;
let webhookWorkerRunning = false;

const eligibleStudentFilter = {
  role: "étudiant",
  isVerified: true,
  isActive: true,
  whatsappOptIn: true,
  $and: [
    { $or: [{ whatsappOptOutAt: null }, { whatsappOptOutAt: { $exists: false } }] },
    { phone: { $nin: ["", null] } },
  ],
};

function logFailure(stage, error, details = {}) {
  console.error("[whatsapp] Workflow failed", {
    stage,
    code: error.code || error.errorCode || "",
    httpStatus: error.statusCode || "",
    ...details,
  });
}

function clientBaseUrl() {
  return (process.env.CLIENT_URL || "http://localhost:5173").replace(/\/+$/, "");
}

function apiConfig() {
  return {
    token: process.env.WA_TOKEN,
    phoneNumberId: process.env.WA_PHONE_NUMBER_ID,
    apiVersion: process.env.WA_API_VERSION || "v23.0",
  };
}

export function isWhatsAppCloudSendingEnabled() {
  const { token, phoneNumberId } = apiConfig();
  return process.env.WA_SEND_ENABLED === "true" && Boolean(token && phoneNumberId);
}

export async function getOptedInWhatsAppRecipients() {
  const students = await User.find(eligibleStudentFilter).select("_id name phone").sort({ name: 1 }).lean();
  return students.flatMap((student) => {
    const phone = normalizeWhatsAppPhone(student.phone);
    return phone ? [{ _id: student._id, name: student.name, phone }] : [];
  });
}

export async function getWhatsAppRecipientCount() {
  return (await getOptedInWhatsAppRecipients()).length;
}

async function ensureRateLimitDocument() {
  try {
    await WhatsAppRateLimit.updateOne(
      { _id: "graph-api" },
      { $setOnInsert: { nextSlotAt: new Date(0) } },
      { upsert: true },
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
}

async function acquireGraphApiSlot() {
  await ensureRateLimitDocument();
  while (true) {
    const now = new Date();
    const slot = await WhatsAppRateLimit.findOneAndUpdate(
      { _id: "graph-api", nextSlotAt: { $lte: now } },
      { $set: { nextSlotAt: new Date(now.getTime() + SEND_INTERVAL_MS) } },
      { new: true },
    ).lean();
    if (slot) return;

    const rateLimit = await WhatsAppRateLimit.findById("graph-api").select("nextSlotAt").lean();
    const waitMs = Math.max(1, (rateLimit?.nextSlotAt?.getTime() || Date.now()) - Date.now());
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
}

export async function sendWhatsAppTemplate({ phone, title, url, fetchImpl = globalThis.fetch }) {
  const { token, phoneNumberId, apiVersion } = apiConfig();
  if (process.env.WA_SEND_ENABLED !== "true") {
    const error = new Error("WhatsApp sending is disabled.");
    error.code = "WHATSAPP_SENDING_DISABLED";
    throw error;
  }
  if (!token || !phoneNumberId) {
    const error = new Error("WhatsApp Cloud API is not configured.");
    error.code = "WHATSAPP_NOT_CONFIGURED";
    throw error;
  }
  if (typeof fetchImpl !== "function") throw new TypeError("A fetch implementation is required.");

  const endpoint = `https://graph.facebook.com/${encodeURIComponent(apiVersion)}/${encodeURIComponent(phoneNumberId)}/messages`;
  const response = await fetchImpl(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(buildWhatsAppTemplatePayload({ to: phone, title, url })),
  });

  let result;
  try {
    result = await response.json();
  } catch {
    result = {};
  }
  if (!response.ok) {
    const error = new Error("WhatsApp Cloud API request failed.");
    error.statusCode = response.status;
    error.errorCode = result.error?.code == null ? String(response.status) : String(result.error.code);
    throw error;
  }
  const wamid = result.messages?.[0]?.id;
  if (typeof wamid !== "string" || !wamid) {
    const error = new Error("WhatsApp Cloud API response did not contain a message ID.");
    error.statusCode = response.status;
    error.code = "WHATSAPP_MESSAGE_ID_MISSING";
    throw error;
  }
  return wamid;
}

async function queueCampaign(newsId) {
  const now = new Date();
  const staleClaimBefore = new Date(now.getTime() - CLAIM_LEASE_MS);
  const claim = await News.findOneAndUpdate(
    {
      _id: newsId,
      status: "published",
      whatsappCampaignRequested: true,
      whatsappCampaignQueuedAt: null,
      $or: [
        { whatsappCampaignClaimedAt: null },
        { whatsappCampaignClaimedAt: { $lt: staleClaimBefore } },
      ],
    },
    { $set: { whatsappCampaignClaimedAt: now } },
    { new: true },
  ).select("_id title");
  if (!claim) return;

  const url = `${clientBaseUrl()}/blog/${claim._id}`;
  let operations = [];
  try {
    const students = User.find(eligibleStudentFilter).select("_id phone").lean().cursor();
    for await (const student of students) {
      const phone = normalizeWhatsAppPhone(student.phone);
      if (!phone) continue;
      operations.push({
        updateOne: {
          filter: { news: claim._id, student: student._id },
          update: {
            $setOnInsert: {
              news: claim._id,
              student: student._id,
              recipientPhone: phone,
              status: "pending",
              nextAttemptAt: new Date(),
            },
          },
          upsert: true,
        },
      });
      if (operations.length === CAMPAIGN_BATCH_SIZE) {
        await WhatsAppMessage.bulkWrite(operations, { ordered: true });
        operations = [];
      }
    }
    if (operations.length) await WhatsAppMessage.bulkWrite(operations, { ordered: true });
    await News.updateOne(
      { _id: claim._id, whatsappCampaignClaimedAt: now },
      {
        $set: { whatsappCampaignQueuedAt: new Date() },
        $unset: { whatsappCampaignClaimedAt: 1 },
      },
    );
  } catch (error) {
    await News.updateOne(
      { _id: claim._id, whatsappCampaignClaimedAt: now },
      { $unset: { whatsappCampaignClaimedAt: 1 } },
    );
    logFailure("queue-campaign", error, { newsId: String(claim._id) });
  }
}

async function queueEligibleCampaigns() {
  const campaigns = await News.find({
    status: "published",
    whatsappCampaignRequested: true,
    whatsappCampaignQueuedAt: null,
  }).select("_id").limit(20).lean();
  for (const campaign of campaigns) await queueCampaign(campaign._id);
}

async function claimNextMessage() {
  const now = new Date();
  const staleClaimBefore = new Date(now.getTime() - CLAIM_LEASE_MS);
  return WhatsAppMessage.findOneAndUpdate(
    {
      attempts: { $lt: MAX_ATTEMPTS },
      $or: [
        { status: "pending", nextAttemptAt: { $lte: now } },
        { status: "sending", claimedAt: { $lt: staleClaimBefore } },
      ],
    },
    { $set: { status: "sending", claimedAt: now }, $inc: { attempts: 1 } },
    { new: true, sort: { nextAttemptAt: 1 } },
  );
}

async function deliverMessage(message) {
  const [news, student] = await Promise.all([
    News.findOne({ _id: message.news, status: "published" }).select("_id title").lean(),
    User.findOne({
      _id: message.student,
      ...eligibleStudentFilter,
    }).select("_id phone").lean(),
  ]);
  if (!news || !student) {
    await WhatsAppMessage.updateOne(
      { _id: message._id, status: "sending", claimedAt: message.claimedAt },
      { $set: { status: "skipped" }, $unset: { claimedAt: 1 } },
    );
    return;
  }

  const phone = normalizeWhatsAppPhone(student.phone);
  if (!phone) {
    await WhatsAppMessage.updateOne(
      { _id: message._id, status: "sending", claimedAt: message.claimedAt },
      { $set: { status: "skipped" }, $unset: { claimedAt: 1 } },
    );
    return;
  }

  try {
    await acquireGraphApiSlot();
    const wamid = await sendWhatsAppTemplate({
      phone,
      title: news.title,
      url: `${clientBaseUrl()}/blog/${news._id}`,
    });
    await WhatsAppMessage.updateOne(
      { _id: message._id, status: "sending", claimedAt: message.claimedAt },
      {
        $set: {
          recipientPhone: phone,
          wamid,
          status: "sent",
          statusUpdatedAt: new Date(),
          errorCode: "",
        },
        $unset: { claimedAt: 1 },
      },
    );
  } catch (error) {
    const retryable = error.code !== "WHATSAPP_NOT_CONFIGURED"
      && (!error.statusCode || error.statusCode === 429 || error.statusCode >= 500);
    const terminal = !retryable || message.attempts >= MAX_ATTEMPTS;
    const backoffMs = Math.min(MAX_BACKOFF_MS, 1_000 * (2 ** Math.min(message.attempts - 1, 12)));
    await WhatsAppMessage.updateOne(
      { _id: message._id, status: "sending", claimedAt: message.claimedAt },
      {
        $set: {
          status: terminal ? "failed" : "pending",
          nextAttemptAt: new Date(Date.now() + backoffMs),
          errorCode: String(error.errorCode || error.code || error.statusCode || "NETWORK_ERROR").slice(0, 80),
        },
        $unset: { claimedAt: 1 },
      },
    );
    logFailure("send-message", error, {
      messageId: String(message._id),
      attempt: message.attempts,
    });
  }
}

async function processWhatsAppMessages() {
  if (workerRunning) return;
  workerRunning = true;
  try {
    await queueEligibleCampaigns();
    const { token, phoneNumberId } = apiConfig();
    if (process.env.WA_SEND_ENABLED !== "true" || !token || !phoneNumberId) return;
    for (let index = 0; index < WORK_BATCH_SIZE; index += 1) {
      const message = await claimNextMessage();
      if (!message) break;
      await deliverMessage(message);
    }
  } catch (error) {
    logFailure("worker", error);
  } finally {
    workerRunning = false;
  }
}

function phoneLookup(phone) {
  const formattedPhone = formatTunisianPhoneFromWhatsApp(phone);
  return {
    role: "étudiant",
    phone: { $in: [formattedPhone, phone, `+${phone}`] },
  };
}

function statusRank(status) {
  return { pending: 0, sending: 0, sent: 1, delivered: 2, read: 3, failed: 3, skipped: 3 }[status] ?? -1;
}

async function applyMessageStatus(update) {
  const current = await WhatsAppMessage.findOne({ wamid: update.wamid })
    .select("_id status statusUpdatedAt")
    .lean();
  if (!current) {
    const error = new Error("Message status arrived before its wamid was stored.");
    error.code = "WHATSAPP_WAMID_NOT_FOUND";
    throw error;
  }
  if (statusRank(current.status) > statusRank(update.status)) return;
  if (statusRank(current.status) === statusRank(update.status)
      && current.statusUpdatedAt && current.statusUpdatedAt >= update.statusUpdatedAt) return;

  await WhatsAppMessage.updateOne(
    { _id: current._id, status: current.status, statusUpdatedAt: current.statusUpdatedAt ?? null },
    {
      $set: {
        status: update.status,
        statusUpdatedAt: update.statusUpdatedAt,
        errorCode: update.errorCode,
      },
    },
  );
}

async function storeIncomingMessage(message) {
  const student = await User.findOne(phoneLookup(message.phone)).select("_id").lean();
  await WhatsAppIncoming.updateOne(
    { wamid: message.wamid },
    {
      $setOnInsert: {
        ...message,
        student: student?._id || null,
      },
    },
    { upsert: true },
  );
}

async function optOutStudent(message) {
  await User.updateMany(
    phoneLookup(message.phone),
    {
      $set: {
        whatsappOptIn: false,
        whatsappOptOutAt: message.receivedAt,
      },
    },
  );
}

async function processWebhookEvent(event) {
  await processWhatsAppWebhookPayload(event.payload, {
    updateStatus: applyMessageStatus,
    recordIncoming: storeIncomingMessage,
    optOut: optOutStudent,
  });
}

async function processWhatsAppWebhookEvents() {
  if (webhookWorkerRunning) return;
  webhookWorkerRunning = true;
  try {
    for (let index = 0; index < WORK_BATCH_SIZE; index += 1) {
      const now = new Date();
      const staleClaimBefore = new Date(now.getTime() - CLAIM_LEASE_MS);
      const event = await WhatsAppWebhookEvent.findOneAndUpdate(
        {
          attempts: { $lt: MAX_ATTEMPTS },
          $or: [
            { status: "pending", nextAttemptAt: { $lte: now } },
            { status: "processing", claimedAt: { $lt: staleClaimBefore } },
          ],
        },
        { $set: { status: "processing", claimedAt: now }, $inc: { attempts: 1 } },
        { new: true, sort: { createdAt: 1 } },
      ).select("+payload");
      if (!event) break;

      try {
        await processWebhookEvent(event);
        await WhatsAppWebhookEvent.updateOne(
          { _id: event._id, status: "processing", claimedAt: now },
          { $set: { status: "processed" }, $unset: { payload: 1, claimedAt: 1 } },
        );
      } catch (error) {
        const terminal = event.attempts >= MAX_ATTEMPTS;
        const retryMs = Math.min(MAX_BACKOFF_MS, 1_000 * (2 ** Math.min(event.attempts - 1, 12)));
        await WhatsAppWebhookEvent.updateOne(
          { _id: event._id, status: "processing", claimedAt: now },
          {
            $set: {
              status: terminal ? "failed" : "pending",
              nextAttemptAt: new Date(Date.now() + retryMs),
              lastErrorCode: String(error.code || "WEBHOOK_PROCESSING_ERROR").slice(0, 80),
            },
            $unset: { claimedAt: 1 },
          },
        );
        logFailure("process-webhook", error, { eventId: String(event._id), attempt: event.attempts });
      }
    }
  } catch (error) {
    logFailure("webhook-worker", error);
  } finally {
    webhookWorkerRunning = false;
  }
}

export async function enqueueWhatsAppWebhook(rawBody, payload) {
  const eventKey = getWebhookEventKey(rawBody);
  await WhatsAppWebhookEvent.updateOne(
    { eventKey },
    { $setOnInsert: { eventKey, payload, status: "pending", nextAttemptAt: new Date() } },
    { upsert: true },
  );
}

export async function processWhatsAppWebhookJobs() {
  await processWhatsAppWebhookEvents();
}

export async function processWhatsAppJobs() {
  await processWhatsAppMessages();
  await processWhatsAppWebhookEvents();
}

export function startWhatsAppWorker() {
  if (workerTimer) return;
  void processWhatsAppMessages();
  workerTimer = setInterval(() => void processWhatsAppMessages(), WORK_INTERVAL_MS);
  workerTimer.unref?.();
}

export function startWhatsAppWebhookWorker() {
  if (webhookTimer) return;
  void processWhatsAppWebhookEvents();
  webhookTimer = setInterval(() => void processWhatsAppWebhookEvents(), WORK_INTERVAL_MS);
  webhookTimer.unref?.();
}
