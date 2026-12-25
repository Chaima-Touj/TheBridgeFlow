/* ── Affichage WhatsApp côté admin ───────────────────────────────────────────
   Numéros toujours au même format (+216 XX XXX XXX) : le stockage ne change
   pas (216XXXXXXXX), seul l'affichage est formaté. Codes d'erreur Meta et
   codes locaux traduits en clés i18n lisibles. */

/** « 21622345678 », « +216 22 345 678 », « 22345678 »… → « +216 22 345 678 ». */
export function formatWhatsAppPhone(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "—";
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("00216")) digits = digits.slice(5);
  else if (digits.startsWith("216") && digits.length === 11) digits = digits.slice(3);
  if (!/^\d{8}$/.test(digits)) return raw;
  return `+216 ${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5)}`;
}

// Filtres du détail d'une campagne, dans l'ordre d'affichage (cumulés comme
// les compteurs : « envoyés » inclut délivrés et lus).
export const WHATSAPP_STATUS_FILTERS = ["all", "pending", "sent", "delivered", "read", "failed", "skipped"];

export function normalizeWhatsAppStatusFilter(value) {
  return WHATSAPP_STATUS_FILTERS.includes(value) ? value : "all";
}

// Statut d'un message (sending = en cours d'envoi, affiché « en attente »).
export function whatsappMessageStatusKey(status) {
  if (status === "sending") return "pending";
  return ["pending", "sent", "delivered", "read", "failed", "skipped"].includes(status) ? status : "pending";
}

export const WHATSAPP_STATUS_BADGES = {
  pending: "badge-warning",
  sent: "badge-primary",
  delivered: "badge-primary",
  read: "badge-success",
  failed: "badge-danger",
  skipped: "badge-muted",
};

export const WHATSAPP_CONSENT_BADGES = {
  subscribed: "badge-success",
  pending: "badge-warning",
  unsubscribed: "badge-danger",
};

const ERROR_LABELS = {
  131026: "notOnWhatsApp",
  131049: "marketingLimit",
  131050: "stoppedMarketing",
  131047: "windowClosed",
  130472: "experiment",
  131000: "metaUnknown",
  131016: "metaUnavailable",
  133004: "metaUnavailable",
  1: "metaUnknown",
  2: "metaUnavailable",
  131021: "sameNumber",
  131051: "unsupported",
  131052: "media",
  131053: "media",
  131048: "spamLimit",
  131056: "pairLimit",
  130429: "rateLimit",
  4: "rateLimit",
  80007: "rateLimit",
  131031: "accountLocked",
  131042: "payment",
  131037: "displayName",
  132000: "template",
  132001: "template",
  132005: "template",
  132007: "template",
  132012: "template",
  132015: "template",
  132016: "template",
  190: "token",
  10: "permission",
  200: "permission",
  3: "permission",
  368: "policy",
  SEND_INTERRUPTED: "interrupted",
  LEASE_EXPIRED: "leaseExpired",
  TIMEOUT: "timeout",
  ECONNRESET: "network",
  UND_ERR_SOCKET: "network",
  EPIPE: "network",
  NETWORK_ERROR: "network",
  ECONNREFUSED: "connection",
  ENOTFOUND: "connection",
  EAI_AGAIN: "connection",
  UND_ERR_CONNECT_TIMEOUT: "connection",
  REQUEST_INVALID: "requestInvalid",
  WHATSAPP_SENDING_DISABLED: "sendingDisabled",
  WHATSAPP_NOT_CONFIGURED: "notConfigured",
  WHATSAPP_MESSAGE_ID_MISSING: "noMessageId",
};

/** Clé i18n (adminWhatsApp.errors.*) d'un code d'erreur stocké sur un message. */
export function whatsappErrorLabelKey(code) {
  const key = String(code ?? "").trim();
  if (!key) return "";
  if (Object.hasOwn(ERROR_LABELS, key)) return ERROR_LABELS[key];
  if (/^HTTP_5\d\d$/.test(key)) return "metaServer";
  if (/^HTTP_429$/.test(key)) return "rateLimit";
  if (/^132\d{3}$/.test(key)) return "template";
  return "unknown";
}

// Libellés des sources de l'historique de consentement.
export const WHATSAPP_CONSENT_SOURCES = [
  "whatsapp_button",
  "whatsapp_text",
  "whatsapp_yes",
  "whatsapp_no",
  "timeout",
  "confirmation_failed",
  "account_settings",
  "registration",
  "admin",
];

export function whatsappConsentSourceKey(source) {
  return WHATSAPP_CONSENT_SOURCES.includes(source) ? source : "unknown";
}

/** Nombre de pages (au moins 1). */
export function pageCount(total, limit) {
  const size = Math.max(1, Number(limit) || 1);
  return Math.max(1, Math.ceil((Number(total) || 0) / size));
}
