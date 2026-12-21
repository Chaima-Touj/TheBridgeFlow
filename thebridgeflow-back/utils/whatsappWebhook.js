import crypto from "crypto";
import { normalizeWhatsAppPhone } from "./whatsappPhone.js";

export function verifyWhatsAppWebhookSignature(rawBody, signature, appSecret) {
  if (!Buffer.isBuffer(rawBody) || typeof signature !== "string" || !appSecret) return false;
  const match = /^sha256=([a-f\d]{64})$/i.exec(signature);
  if (!match) return false;
  const expected = crypto.createHmac("sha256", appSecret).update(rawBody).digest();
  const received = Buffer.from(match[1], "hex");
  return received.length === expected.length && crypto.timingSafeEqual(received, expected);
}

export function getWebhookEventKey(rawBody) {
  if (!Buffer.isBuffer(rawBody)) throw new TypeError("Webhook body must be a Buffer.");
  return crypto.createHash("sha256").update(rawBody).digest("hex");
}

function toWebhookDate(timestamp) {
  const seconds = Number(timestamp);
  return Number.isFinite(seconds) ? new Date(seconds * 1000) : new Date();
}

function messageText(message) {
  if (typeof message.text?.body === "string") return message.text.body;
  if (typeof message.button?.text === "string") return message.button.text;
  if (typeof message.button?.payload === "string") return message.button.payload;
  const reply = message.interactive?.button_reply || message.interactive?.list_reply;
  return reply?.title || reply?.id || "";
}

export function normalizeWhatsAppReply(value) {
  return typeof value === "string"
    ? value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/\s+/g, " ").toUpperCase()
    : "";
}

export function isWhatsAppOptOutReply(value) {
  return ["STOP", "ARRET", "ARRETER LES MESSAGES", "ARRETER LES PROMOTIONS"]
    .includes(normalizeWhatsAppReply(value));
}

export function extractWhatsAppWebhookUpdates(payload) {
  const statuses = [];
  const incoming = [];
  for (const entry of payload?.entry || []) {
    for (const change of entry.changes || []) {
      const value = change.value || {};
      for (const status of value.statuses || []) {
        if (!status.id || !["sent", "delivered", "read", "failed"].includes(status.status)) continue;
        statuses.push({
          wamid: status.id,
          status: status.status,
          statusUpdatedAt: toWebhookDate(status.timestamp),
          errorCode: status.errors?.[0]?.code == null ? "" : String(status.errors[0].code),
        });
      }
      for (const message of value.messages || []) {
        const phone = normalizeWhatsAppPhone(message.from || "");
        if (!message.id || !phone) continue;
        incoming.push({
          wamid: message.id,
          phone,
          text: messageText(message).slice(0, 4096),
          messageType: String(message.type || "text").slice(0, 40),
          receivedAt: toWebhookDate(message.timestamp),
        });
      }
    }
  }
  return { statuses, incoming };
}

export async function processWhatsAppWebhookPayload(payload, handlers) {
  const updates = extractWhatsAppWebhookUpdates(payload);
  for (const status of updates.statuses) await handlers.updateStatus(status);
  for (const message of updates.incoming) {
    await handlers.recordIncoming(message);
    if (isWhatsAppOptOutReply(message.text)) await handlers.optOut(message);
  }
  return updates;
}
