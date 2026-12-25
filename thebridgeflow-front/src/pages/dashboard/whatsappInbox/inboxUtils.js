/* ── Boîte de réception de l'admin : fonctions pures ─────────────────────────
   Aucune dépendance à React ni à i18next : tout est testable avec node --test.
   Les textes affichés restent dans les fichiers de langue ; ces fonctions
   renvoient des clés, des nombres ou des dates formatées par Intl. */

import { whatsappErrorLabelKey } from "../../../utils/whatsappDisplay.js";

export const INBOX_FILTERS = ["all", "unread", "unknown", "unsubscribed"];
export const WHATSAPP_TABS = ["conversations", "campaigns", "optouts"];
export const INBOX_PAGE_SIZE = 30;
export const INBOX_MAX_PAGE_SIZE = 50;
export const MESSAGE_MAX_LENGTH = 4096;
export const MESSAGE_COUNTER_FROM = 3500;
export const TEMPLATE_VARIABLE_MAX = 1000;
export const TEMPLATE_BODY_MAX = 1024;

const PHONE_PATTERN = /^216\d{8}$/;
export const CLIENT_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
// Même marge que le serveur : la fenêtre est considérée fermée 60 s avant
// son expiration réelle (un message parti à la dernière seconde serait refusé).
export const WINDOW_SAFETY_MS = 60_000;
export const WINDOW_DURATION_MS = 24 * HOUR_MS;
export const CLOSING_SOON_MS = HOUR_MS;

const LOCALES = { fr: "fr-FR", en: "en-GB", ar: "ar-TN" };
export const intlLocale = (language) => {
  const base = String(language || "fr").toLowerCase().split("-")[0];
  return LOCALES[base] || LOCALES.fr;
};

const timeOf = (value) => {
  if (value === null || value === undefined || value === "") return Number.NaN;
  let time;
  if (value instanceof Date) time = value.getTime();
  else if (typeof value === "number") time = value;
  else time = Date.parse(value);
  return Number.isNaN(time) ? Number.NaN : time;
};

/* ── URL : onglet et numéro sélectionné ─────────────────────────────────── */
export function normalizeWhatsAppTab(value) {
  return WHATSAPP_TABS.includes(value) ? value : "conversations";
}

export function normalizeInboxFilter(value) {
  return INBOX_FILTERS.includes(value) ? value : "all";
}

/** « 21622345678 » si le numéro est valide, sinon "". */
export function normalizeInboxPhone(value) {
  const phone = String(value ?? "").trim();
  return PHONE_PATTERN.test(phone) ? phone : "";
}

/* ── Avatar ─────────────────────────────────────────────────────────────── */
/** « Amel Ben Salah » → « AB » ; « Amel » → « A » ; "" si aucun nom. */
export function initials(name) {
  const words = String(name ?? "")
    .split(/\s+/)
    .map((word) => Array.from(word).filter((char) => /\p{L}|\p{N}/u.test(char)).join(""))
    .filter(Boolean);
  if (!words.length) return "";
  const first = Array.from(words[0])[0];
  const second = words.length > 1 ? Array.from(words[1])[0] : "";
  return `${first}${second}`.toLocaleUpperCase();
}

// Nombre de teintes d'avatar (fond pastel + initiales foncées, définies dans le CSS
// pour le thème clair et le thème sombre).
export const AVATAR_TONES = 8;

/** Teinte stable (0 à 7) dérivée du nom : la même à chaque affichage. */
export function avatarTone(key) {
  let hash = 0;
  for (const char of String(key ?? "")) hash = (hash * 31 + char.codePointAt(0)) >>> 0;
  return hash % AVATAR_TONES;
}

export function firstName(name) {
  return String(name ?? "").trim().split(/\s+/)[0] || "";
}

/* ── Dates (heure locale du navigateur) ─────────────────────────────────── */
function dayStart(time) {
  const date = new Date(time);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** Nombre de jours calendaires entre la date et « maintenant » (0 = aujourd'hui). */
export function calendarDayDiff(value, now) {
  const time = timeOf(value);
  const reference = timeOf(now);
  if (Number.isNaN(time) || Number.isNaN(reference)) return Number.NaN;
  // Arrondi : un passage à l'heure d'été/hiver décale les minuits d'une heure.
  return Math.round((dayStart(reference) - dayStart(time)) / DAY_MS);
}

/** "today" | "yesterday" | "date" — libellé du séparateur de jour. */
export function dayKind(value, now) {
  const diff = calendarDayDiff(value, now);
  if (diff === 0) return "today";
  if (diff === 1) return "yesterday";
  return "date";
}

const capitalize = (text) => (text ? text.charAt(0).toLocaleUpperCase() + text.slice(1) : text);

/** « Lundi 22 décembre » (année ajoutée si ce n'est pas l'année en cours). */
export function formatDayDate(value, language, now) {
  const time = timeOf(value);
  if (Number.isNaN(time)) return "";
  const sameYear = new Date(time).getFullYear() === new Date(timeOf(now)).getFullYear();
  const text = new Intl.DateTimeFormat(intlLocale(language), {
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(sameYear ? {} : { year: "numeric" }),
    numberingSystem: "latn",
  }).format(time);
  return capitalize(text);
}

/** Heure « 14:32 » (24 h, chiffres latins). */
export function formatClock(value, language) {
  const time = timeOf(value);
  if (Number.isNaN(time)) return "";
  return new Intl.DateTimeFormat(intlLocale(language), {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    numberingSystem: "latn",
  }).format(time);
}

/**
 * Heure affichée dans la liste : aujourd'hui → « 14:32 », hier → kind
 * "yesterday" (libellé traduit par l'appelant), cette semaine → jour
 * abrégé (« Lun. »), sinon « 20/12 » (« 20/12/25 » une autre année).
 */
export function listTimeLabel(value, now, language) {
  const diff = calendarDayDiff(value, now);
  if (Number.isNaN(diff)) return { kind: "none", text: "" };
  const time = timeOf(value);
  if (diff <= 0) return { kind: "time", text: formatClock(time, language) };
  if (diff === 1) return { kind: "yesterday", text: "" };
  const locale = intlLocale(language);
  if (diff < 7) {
    const weekday = new Intl.DateTimeFormat(locale, { weekday: "short" }).format(time);
    return { kind: "weekday", text: capitalize(weekday) };
  }
  const sameYear = new Date(time).getFullYear() === new Date(timeOf(now)).getFullYear();
  const text = new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "2-digit",
    ...(sameYear ? {} : { year: "2-digit" }),
    numberingSystem: "latn",
  }).format(time);
  return { kind: "date", text };
}

/** Messages entrecoupés de séparateurs de jour : [{ type: "day" | "message" }]. */
export function groupMessagesByDay(messages = []) {
  const items = [];
  let previousDay = null;
  for (const message of messages) {
    const time = timeOf(message.at);
    const day = Number.isNaN(time) ? previousDay : dayStart(time);
    if (day !== null && day !== previousDay) {
      items.push({ type: "day", key: `day:${day}`, at: new Date(day).toISOString() });
      previousDay = day;
    }
    items.push({ type: "message", key: message.id, message });
  }
  return items;
}

// Seuls les messages simples (texte, pièce jointe) se suivent dans un même
// groupe ; actualités, modèles, réponses automatiques et réponses par bouton
// sont des cartes à part.
const GROUPABLE_KINDS = new Set(["text", "media"]);

function messageGroupKey(message) {
  if (!GROUPABLE_KINDS.has(message?.kind || "text")) return null;
  if (message.direction !== "out") return "in";
  return `out:${message.sentBy?._id || message.sentBy?.name || ""}`;
}

/**
 * Ajoute { first, last } aux messages de groupMessagesByDay : messages
 * consécutifs du même côté et du même auteur (sans séparateur de jour entre
 * eux). La queue de bulle et le nom de l'auteur ne sont affichés qu'une fois.
 */
export function withGroupFlags(items = []) {
  return items.map((item, index) => {
    if (item.type !== "message") return item;
    const key = messageGroupKey(item.message);
    const same = (other) => key !== null && other?.type === "message" && messageGroupKey(other.message) === key;
    return { ...item, first: !same(items[index - 1]), last: !same(items[index + 1]) };
  });
}

/* ── Fenêtre de 24 h ────────────────────────────────────────────────────── */
/** Expiration de la fenêtre (ms) : windowExpiresAt du serveur, sinon dernier message reçu + 24 h. */
export function windowExpiry(conversation) {
  const explicit = timeOf(conversation?.windowExpiresAt);
  if (!Number.isNaN(explicit)) return explicit;
  const lastIncoming = timeOf(conversation?.lastIncomingAt);
  return Number.isNaN(lastIncoming) ? Number.NaN : lastIncoming + WINDOW_DURATION_MS;
}

/**
 * État de la fenêtre à l'instant « now » :
 * { open, neverOpened, remainingMs, closingSoon, closedForMs }.
 */
export function windowInfo(conversation, now) {
  const expiry = windowExpiry(conversation);
  const reference = timeOf(now);
  if (Number.isNaN(expiry) || Number.isNaN(reference)) {
    return { open: false, neverOpened: true, remainingMs: 0, closingSoon: false, closedForMs: 0 };
  }
  const remainingMs = expiry - WINDOW_SAFETY_MS - reference;
  if (remainingMs > 0) {
    return { open: true, neverOpened: false, remainingMs, closingSoon: remainingMs < CLOSING_SOON_MS, closedForMs: 0 };
  }
  return { open: false, neverOpened: false, remainingMs: 0, closingSoon: false, closedForMs: Math.max(0, reference - expiry) };
}

/** Part de la fenêtre qui reste (0 à 100), pour la barre sous l'en-tête du fil. */
export function windowProgress(info) {
  if (!info?.open) return 0;
  return Math.max(0, Math.min(100, (info.remainingMs / WINDOW_DURATION_MS) * 100));
}

/** « ouverte », « ferme bientôt » (moins d'une heure) ou null : pastille de l'avatar. */
export function windowDot(info) {
  if (!info?.open) return null;
  return info.closingSoon ? "soon" : "open";
}

/** Durée découpée pour l'affichage : { days, hours, minutes } (arrondie à la minute inférieure). */
export function durationParts(ms) {
  const total = Math.max(0, Math.floor((Number(ms) || 0) / MINUTE_MS));
  return { days: Math.floor(total / 1440), hours: Math.floor((total % 1440) / 60), minutes: total % 60 };
}

/**
 * Clé + valeurs i18n d'une durée (adminWhatsApp.inbox.duration.*) :
 * « 23 h 41 min », « 41 min », « moins d'une minute », « 2 j » ou « 3 h ».
 * mode "remaining" (heures + minutes) ou "since" (plus grande unité seule).
 */
export function durationLabel(ms, mode = "remaining") {
  const { days, hours, minutes } = durationParts(ms);
  if (mode === "since") {
    if (days > 0) return { key: "days", values: { count: days } };
    if (hours > 0) return { key: "hours", values: { count: hours } };
    if (minutes > 0) return { key: "minutes", values: { count: minutes } };
    return { key: "lessThanMinute", values: {} };
  }
  const totalHours = days * 24 + hours;
  if (totalHours > 0) return { key: "hoursMinutes", values: { hours: totalHours, minutes } };
  if (minutes > 0) return { key: "minutes", values: { count: minutes } };
  return { key: "lessThanMinute", values: {} };
}

/* ── Statuts et coches ──────────────────────────────────────────────────── */
// Même ordre que le serveur (utils/whatsappStatus.js) : un statut ne recule
// jamais, un échec ne remplace qu'un message seulement envoyé.
const STATUS_RANK = { sending: 0, sent: 1, failed: 2, delivered: 3, read: 4 };

export function statusRank(status) {
  return Object.hasOwn(STATUS_RANK, status) ? STATUS_RANK[status] : -1;
}

/** "sending" | "sent" | "delivered" | "read" | "failed" | null (message reçu). */
export function tickState(message) {
  if (!message || message.direction !== "out") return null;
  return Object.hasOwn(STATUS_RANK, message.status) ? message.status : "sent";
}

/* ── Messages : fusion (optimiste + serveur), tri ───────────────────────── */
export const isLocalMessage = (message) => String(message?.id ?? "").startsWith("local:");

export function sortMessages(messages) {
  return [...messages].sort((a, b) => {
    const diff = (timeOf(a.at) || 0) - (timeOf(b.at) || 0);
    if (diff !== 0) return diff;
    return String(a.id).localeCompare(String(b.id));
  });
}

function preferMessage(existing, next) {
  if (isLocalMessage(existing)) return next;
  const currentRank = statusRank(existing.status);
  const nextRank = statusRank(next.status);
  // Réponse plus ancienne arrivée après un statut plus récent : on garde le plus avancé.
  if (currentRank >= 0 && nextRank >= 0 && nextRank < currentRank) return existing;
  return next;
}

/**
 * Ajoute ou met à jour des messages (par id). Un message du serveur remplace
 * la bulle locale qui porte le même clientId ; une bulle locale n'est jamais
 * ajoutée si le serveur a déjà ce clientId. Avec floorAt (historique pas
 * entièrement chargé), un message inconnu plus ancien que floorAt est ignoré :
 * il apparaîtra en chargeant les messages précédents.
 */
export function mergeMessages(current = [], incoming = [], { floorAt = null } = {}) {
  const byId = new Map(current.map((message) => [message.id, message]));
  const floor = timeOf(floorAt);
  for (const message of incoming) {
    if (!message?.id) continue;
    if (isLocalMessage(message)) {
      const confirmed = [...byId.values()].some((entry) => !isLocalMessage(entry) && entry.clientId && entry.clientId === message.clientId);
      if (!confirmed) byId.set(message.id, message);
      continue;
    }
    if (message.clientId) byId.delete(`local:${message.clientId}`);
    const existing = byId.get(message.id);
    if (existing) {
      byId.set(message.id, preferMessage(existing, message));
    } else if (Number.isNaN(floor) || !(timeOf(message.at) < floor)) {
      byId.set(message.id, message);
    }
  }
  return sortMessages([...byId.values()]);
}

/** Point de départ du premier « since » quand le serveur n'a pas encore donné serverTime. */
export function latestMessageTime(messages = [], fallback = null) {
  let latest = timeOf(fallback);
  for (const message of messages) {
    if (isLocalMessage(message)) continue;
    for (const value of [message.at, message.statusAt]) {
      const time = timeOf(value);
      if (!Number.isNaN(time) && (Number.isNaN(latest) || time > latest)) latest = time;
    }
  }
  return Number.isNaN(latest) ? new Date(0).toISOString() : new Date(latest).toISOString();
}

/** since = serverTime précédent − 5 s (marge : écritures concurrentes). */
export function sinceFrom(serverTime, marginMs = 5000) {
  const time = timeOf(serverTime);
  return Number.isNaN(time) ? null : new Date(time - marginMs).toISOString();
}

/** Identifiant d'idempotence d'un envoi (/^[A-Za-z0-9_-]{8,64}$/). */
export function newClientId(cryptoImpl = globalThis.crypto) {
  if (typeof cryptoImpl?.randomUUID === "function") return cryptoImpl.randomUUID().replace(/-/g, "");
  if (typeof cryptoImpl?.getRandomValues === "function") {
    const bytes = cryptoImpl.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`.padEnd(16, "0");
}

/* ── Liste des conversations ────────────────────────────────────────────── */
export function sortConversations(conversations) {
  return [...conversations].sort((a, b) => {
    const diff = (timeOf(b.lastMessageAt) || 0) - (timeOf(a.lastMessageAt) || 0);
    return diff !== 0 ? diff : String(a.phone).localeCompare(String(b.phone));
  });
}

/**
 * Rafraîchissement périodique : « fresh » est la première page renvoyée par
 * le serveur. Si elle couvre tout ce qui était chargé (complete), elle
 * remplace la liste ; sinon on garde la suite déjà chargée (plus ancienne que
 * le dernier élément frais), sans doublon.
 */
export function mergeConversationLists(previous = [], fresh = [], { complete = false } = {}) {
  if (complete || !previous.length) return sortConversations(fresh);
  const freshPhones = new Set(fresh.map((conversation) => conversation.phone));
  const boundary = fresh.length ? timeOf(fresh[fresh.length - 1].lastMessageAt) : Number.POSITIVE_INFINITY;
  const tail = previous.filter((conversation) => !freshPhones.has(conversation.phone)
    && (timeOf(conversation.lastMessageAt) || 0) < boundary);
  return sortConversations([...fresh, ...tail]);
}

/** Page suivante (« Charger plus ») ajoutée sans doublon. */
export function appendConversations(previous = [], next = []) {
  const byPhone = new Map(previous.map((conversation) => [conversation.phone, conversation]));
  for (const conversation of next) {
    if (!byPhone.has(conversation.phone)) byPhone.set(conversation.phone, conversation);
  }
  return sortConversations([...byPhone.values()]);
}

/** Remplace une conversation déjà affichée (même numéro), sans en ajouter. */
export function replaceConversation(list = [], conversation) {
  if (!conversation?.phone || !list.some((entry) => entry.phone === conversation.phone)) return list;
  return sortConversations(list.map((entry) => (entry.phone === conversation.phone ? { ...entry, ...conversation } : entry)));
}

/** Page à demander pour « Charger plus » : jamais de trou, au pire un recouvrement (dédoublonné). */
export function nextPageNumber(loadedCount, pageSize = INBOX_PAGE_SIZE) {
  return Math.floor(Math.max(0, loadedCount) / pageSize) + 1;
}

/** Statut d'abonnement affiché dans la liste : "pending" | "unsubscribed" | "unknown" | null. */
export function conversationTag(conversation) {
  if (!conversation?.student) return conversation?.optedOut ? "unsubscribed" : "unknown";
  if (conversation.optedOut || conversation.student.consentStatus === "unsubscribed") return "unsubscribed";
  if (conversation.student.consentStatus === "pending") return "pending";
  return null;
}

/* ── Texte des messages : liens cliquables ──────────────────────────────── */
const URL_PATTERN = /\bhttps?:\/\/[^\s<>"']+/gi;
const TRAILING_PUNCTUATION = /[.,;:!?)\]»]+$/;

/** Découpe un texte en morceaux { type: "text" | "link" } (http/https uniquement). */
export function splitLinks(text) {
  const value = String(text ?? "");
  const parts = [];
  let cursor = 0;
  for (const match of value.matchAll(URL_PATTERN)) {
    let url = match[0];
    const trailing = url.match(TRAILING_PUNCTUATION)?.[0] || "";
    if (trailing) url = url.slice(0, -trailing.length);
    if (match.index > cursor) parts.push({ type: "text", value: value.slice(cursor, match.index) });
    parts.push({ type: "link", value: url, href: url });
    cursor = match.index + url.length;
  }
  if (cursor < value.length) parts.push({ type: "text", value: value.slice(cursor) });
  return parts;
}

/* ── Échecs ─────────────────────────────────────────────────────────────── */
/** Clé adminWhatsApp.errors.* d'un échec enregistré par le serveur. */
export function failureLabelKey(code) {
  const key = String(code ?? "").trim();
  if (key === "WINDOW_CLOSED") return "windowClosed";
  if (key === "SENDING_DISABLED") return "sendingDisabled";
  return whatsappErrorLabelKey(key) || "unknown";
}

/**
 * Erreur HTTP d'un envoi libre → { code, retry, windowClosed, disabled }.
 * retry : la bulle locale propose « Réessayer » (même clientId, sans doublon).
 */
export function sendFailure(error) {
  const response = error?.response;
  if (!response) return { code: "NETWORK", retry: true, windowClosed: false, disabled: false };
  const status = response.status;
  const code = response.data?.code || "";
  if (status === 409 && (code === "WINDOW_CLOSED" || !code)) return { code: "WINDOW_CLOSED", retry: false, windowClosed: true, disabled: false };
  if (status === 503) return { code: "SENDING_DISABLED", retry: true, windowClosed: false, disabled: true };
  if (status === 400) return { code: code === "TEXT_INVALID" ? "TEXT_INVALID" : "REQUEST_INVALID", retry: false, windowClosed: false, disabled: false };
  if (status === 404) return { code: "NOT_FOUND", retry: false, windowClosed: false, disabled: false };
  if (status >= 500) return { code: "SERVER", retry: true, windowClosed: false, disabled: false };
  return { code: "REQUEST_INVALID", retry: false, windowClosed: false, disabled: false };
}

/** Erreur HTTP d'un envoi de modèle → { key, values, missing } (adminWhatsApp.inbox.templates.errors.*). */
export function templateSendError(error) {
  const response = error?.response;
  if (!response) return { key: "network", values: {}, missing: [], definitive: false };
  const { status } = response;
  const data = response.data || {};
  if (status === 403) return { key: data.code === "RECIPIENT_UNSUBSCRIBED" || !data.code ? "recipientUnsubscribed" : "forbidden", values: {}, missing: [], definitive: true };
  if (status === 429) return { key: "dailyLimit", values: { date: data.nextSlotAt || "" }, missing: [], definitive: true };
  if (status === 400 && data.code === "VARIABLES_INVALID") return { key: "variablesInvalid", values: {}, missing: Array.isArray(data.missing) ? data.missing : [], definitive: true };
  if (status === 400 && data.code === "TEMPLATE_NOT_ALLOWED") return { key: "templateNotAllowed", values: {}, missing: [], definitive: true };
  if (status === 400) return { key: "invalid", values: {}, missing: [], definitive: true };
  if (status === 404) return { key: "notFound", values: {}, missing: [], definitive: true };
  if (status === 503) return { key: "sendingDisabled", values: {}, missing: [], definitive: true };
  return { key: "server", values: {}, missing: [], definitive: false };
}

/* ── Modèles (templates) ────────────────────────────────────────────────── */
const PLACEHOLDER = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;

/** Variables présentes dans un texte, dans l'ordre, sans doublon : ["1", "2"]. */
export function placeholderTokens(text) {
  const tokens = [];
  for (const match of String(text ?? "").matchAll(PLACEHOLDER)) {
    if (!tokens.includes(match[1])) tokens.push(match[1]);
  }
  return tokens;
}

function buttonIndexOf(template, variable) {
  if (Number.isInteger(variable.buttonIndex)) return variable.buttonIndex;
  const parsed = Number.parseInt(variable.buttonIndex, 10);
  if (Number.isInteger(parsed)) return parsed;
  return (template.buttons || []).findIndex((button) => button.hasVariable || placeholderTokens(button.url).length > 0);
}

function componentText(template, variable) {
  if (variable.component === "header") return template.header?.text || "";
  if (variable.component === "button") return template.buttons?.[buttonIndexOf(template, variable)]?.url || "";
  return template.body || "";
}

/**
 * Nom de la variable dans le texte ({{1}} ou {{prenom}}) : dernier segment de
 * la clé s'il existe dans le composant (« body.1 », « 1 », « body.prenom »),
 * sinon la n-ième variable de ce composant (clé du type « button.0 »).
 */
export function variableToken(template, variable) {
  if (!template || !variable) return null;
  const tokens = placeholderTokens(componentText(template, variable));
  if (!tokens.length) return null;
  const last = String(variable.key ?? "").split(/[.:/|]/).pop();
  if (tokens.includes(last)) return last;
  const siblings = (template.variables || []).filter((entry) => entry.component === variable.component
    && (variable.component !== "button" || buttonIndexOf(template, entry) === buttonIndexOf(template, variable)));
  const index = siblings.findIndex((entry) => entry.key === variable.key);
  return tokens[index] ?? null;
}

/** Comme le serveur : retours à la ligne et tabulations → espace, espaces multiples réduits. */
export function cleanTemplateValue(value) {
  return String(value ?? "").replace(/[\r\n\t]+/g, " ").replace(/ {2,}/g, " ").trim();
}

function fill(text, replacements) {
  return String(text ?? "").replace(PLACEHOLDER, (whole, token) => (
    Object.hasOwn(replacements, token) && replacements[token] !== "" ? replacements[token] : whole
  ));
}

/** Texte du modèle avec les valeurs saisies (variables vides laissées en {{n}}). */
export function renderTemplate(template, values = {}) {
  if (!template) return null;
  const byComponent = { header: {}, body: {}, button: {} };
  const buttonValues = {};
  for (const variable of template.variables || []) {
    const token = variableToken(template, variable);
    if (!token) continue;
    const value = cleanTemplateValue(values[variable.key]);
    if (variable.component === "button") {
      const index = buttonIndexOf(template, variable);
      buttonValues[index] = { ...(buttonValues[index] || {}), [token]: value };
    } else if (byComponent[variable.component]) {
      byComponent[variable.component][token] = value;
    }
  }
  return {
    header: template.header?.text ? fill(template.header.text, byComponent.header) : "",
    body: fill(template.body, byComponent.body),
    footer: template.footer || "",
    buttons: (template.buttons || []).map((button, index) => ({
      type: String(button.type || "").toLowerCase(),
      text: button.text || "",
      url: button.url ? fill(button.url, buttonValues[index] || {}) : "",
    })),
  };
}

/** Contrôles avant envoi : { missing, tooLong, bodyTooLong, valid }. */
export function templateValidation(template, values = {}) {
  const missing = [];
  const tooLong = [];
  for (const variable of template?.variables || []) {
    const value = cleanTemplateValue(values[variable.key]);
    if (!value) missing.push(variable.key);
    else if (value.length > TEMPLATE_VARIABLE_MAX) tooLong.push(variable.key);
  }
  const rendered = renderTemplate(template, values);
  const bodyTooLong = Boolean(rendered && rendered.body.length > TEMPLATE_BODY_MAX);
  return { missing, tooLong, bodyTooLong, valid: Boolean(template) && !missing.length && !tooLong.length && !bodyTooLong };
}

/** Clé stable d'un modèle (même nom possible dans plusieurs langues). */
export const templateKey = (template) => `${template?.name ?? ""}|${template?.language ?? ""}`;

/** Valeurs de départ : la première variable du corps reçoit le prénom de l'étudiant. */
export function initialTemplateValues(template, studentName) {
  const values = {};
  const firstBody = (template?.variables || []).find((variable) => variable.component === "body");
  const name = firstName(studentName);
  if (firstBody && name) values[firstBody.key] = name;
  return values;
}

/* ── Saisie ─────────────────────────────────────────────────────────────── */
/**
 * Insère « insert » à la place de la sélection [start, end] (au curseur si
 * start === end, à la fin si la position est inconnue) : { text, caret }.
 */
export function insertText(text, insert, start, end = start) {
  const value = String(text ?? "");
  const length = value.length;
  const from = Number.isInteger(start) ? Math.max(0, Math.min(start, length)) : length;
  const to = Number.isInteger(end) ? Math.max(from, Math.min(end, length)) : from;
  const added = String(insert ?? "");
  return { text: value.slice(0, from) + added + value.slice(to), caret: from + added.length };
}
