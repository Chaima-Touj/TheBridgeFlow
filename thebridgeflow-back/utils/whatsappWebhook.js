import crypto from "crypto";
import { normalizeWhatsAppPhone } from "./whatsappPhone.js";
import {
  WHATSAPP_CONSENT_MESSAGES,
  WHATSAPP_OPT_OUT_CONFIRM_NO_ID,
  WHATSAPP_OPT_OUT_CONFIRM_YES_ID,
} from "./whatsappPayload.js";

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

// Every value a reply can carry: typed text, the visible text of a template
// quick-reply button and its payload, an interactive reply's title and id.
function replyValues(message) {
  const reply = message.interactive?.button_reply || message.interactive?.list_reply;
  return [
    message.text?.body,
    message.button?.text,
    message.button?.payload,
    reply?.title,
    reply?.id,
  ].filter((value) => typeof value === "string" && value.trim());
}

function messageText(message) {
  return replyValues(message)[0] || "";
}

// Case-, accent- and punctuation-insensitive: "Arrêter les messages !",
// "arreter-les-messages" and "ARRETER LES MESSAGES" compare equal.
export function normalizeWhatsAppReply(value) {
  return typeof value === "string"
    ? value
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim()
      .toUpperCase()
    : "";
}

// Replies that withdraw consent. The template's quick-reply button is
// « Arreter les messages »; Meta's own marketing opt-out button is
// « Arrêter les promotions » / « Stop promotions ».
const OPT_OUT_REPLIES = new Set([
  "STOP",
  "STOP PROMOTIONS",
  "ARRET",
  "ARRETER",
  "ARRETER LES MESSAGES",
  "ARRETER LES PROMOTIONS",
  "SE DESABONNER",
  "DESABONNER",
  "DESABONNEMENT",
  "DESINSCRIRE",
  "SE DESINSCRIRE",
  "UNSUBSCRIBE",
  "إيقاف",
  "ايقاف",
  "توقف",
].map(normalizeWhatsAppReply));

export function isWhatsAppOptOutReply(value) {
  return OPT_OUT_REPLIES.has(normalizeWhatsAppReply(value));
}

const CONFIRM_YES_REPLIES = new Set([WHATSAPP_OPT_OUT_CONFIRM_YES_ID, WHATSAPP_CONSENT_MESSAGES.yesTitle].map(normalizeWhatsAppReply));
const CONFIRM_NO_REPLIES = new Set([WHATSAPP_OPT_OUT_CONFIRM_NO_ID, WHATSAPP_CONSENT_MESSAGES.noTitle].map(normalizeWhatsAppReply));
// Réponse écrite à la question de confirmation (prise en compte uniquement
// pendant une demande d'arrêt en attente).
const YES_WORDS = new Set(["OUI", "YES", "نعم"].map(normalizeWhatsAppReply));
const NO_WORDS = new Set(["NON", "NO", "لا"].map(normalizeWhatsAppReply));

/**
 * Rôle d'un message reçu dans le consentement WhatsApp :
 * "confirm_yes" / "confirm_no" (boutons du message de confirmation),
 * "opt_out" (STOP, ARRET, bouton « Arreter les messages »…),
 * "yes_word" / "no_word" (« oui » / « non » écrits), ou null.
 */
export function whatsappConsentReply(message) {
  const values = replyValues(message || {}).map(normalizeWhatsAppReply);
  if (values.some((value) => CONFIRM_YES_REPLIES.has(value))) return "confirm_yes";
  if (values.some((value) => CONFIRM_NO_REPLIES.has(value))) return "confirm_no";
  if (values.some((value) => OPT_OUT_REPLIES.has(value))) return "opt_out";
  const typed = normalizeWhatsAppReply(message?.text?.body);
  if (YES_WORDS.has(typed)) return "yes_word";
  if (NO_WORDS.has(typed)) return "no_word";
  return null;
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
          errorMessage: String(
            status.errors?.[0]?.error_data?.details || status.errors?.[0]?.message || status.errors?.[0]?.title || "",
          ).slice(0, 1000),
        });
      }
      for (const message of value.messages || []) {
        const phone = normalizeWhatsAppPhone(message.from || "");
        if (!message.id || !phone) continue;
        const consentReply = whatsappConsentReply(message);
        incoming.push({
          wamid: message.id,
          phone,
          text: messageText(message).slice(0, 4096),
          messageType: String(message.type || "text").slice(0, 40),
          receivedAt: toWebhookDate(message.timestamp),
          optOut: consentReply === "opt_out",
          consentReply,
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
    if (message.consentReply && handlers.consentReply) await handlers.consentReply(message);
    if (handlers.afterIncoming) await handlers.afterIncoming(message);
  }
  return updates;
}
