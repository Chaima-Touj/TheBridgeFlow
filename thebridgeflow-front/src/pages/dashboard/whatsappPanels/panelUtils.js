/* ── Sections « Campagnes » et « Désinscriptions » : fonctions pures ─────────
   Aucune dépendance à React ni à i18next (testé avec node --test) : les
   fonctions renvoient des clés et des nombres, les textes restent dans les
   fichiers de langue. */

import { WHATSAPP_CONSENT_SOURCES, formatWhatsAppPhone, normalizeWhatsAppStatusFilter } from "../../../utils/whatsappDisplay.js";
import { calendarDayDiff, formatClock, intlLocale } from "../whatsappInbox/inboxUtils.js";

export const CAMPAIGN_FILTERS = ["all", "active", "failed"];
export const OPT_OUT_FILTERS = ["all", "pending", "unsubscribed", "subscribed"];
export const RECIPIENTS_PAGE_SIZE = 50;
// Maximum accepté par le serveur (CAMPAIGN_PAGE_SIZE_MAX).
const RECIPIENTS_PAGE_MAX = 100;
// En dessous, un pourcentage donne une fausse impression : on affiche « 4 sur 7 ».
export const SMALL_GROUP = 30;
// Même durée que le serveur (OPT_OUT_CONFIRMATION_WINDOW_MS).
export const CONFIRMATION_WINDOW_MS = 24 * 3_600_000;
const MINUTE_MS = 60_000;

const EMPTY_TOTALS = { recipients: 0, sent: 0, delivered: 0, read: 0, failed: 0, pending: 0, skipped: 0 };

/** Identifiant MongoDB lu dans l'URL, "" s'il est invalide. */
export function normalizeObjectId(value) {
  const id = String(value ?? "").trim();
  return /^[a-f\d]{24}$/i.test(id) ? id : "";
}

// Sélection propre à chaque section, retirée de l'URL quand on en change.
const SECTION_PARAMS = { conversations: ["phone"], campaigns: ["campaign", "status"], optouts: ["student"] };

/** Paramètres d'URL de la section `tab` : ceux des autres sections sont retirés. */
export function sectionParams(params, tab) {
  const next = new URLSearchParams(params);
  next.set("tab", tab);
  for (const [section, names] of Object.entries(SECTION_PARAMS)) {
    if (section !== tab) names.forEach((name) => next.delete(name));
  }
  return next;
}

/** Adresse d'une conversation (section « Conversations »). */
export const conversationPath = (phone) => `/dashboard/admin/whatsapp?${new URLSearchParams({ tab: "conversations", phone })}`;

/** Adresse d'une campagne (section « Campagnes »), avec son filtre de statut. */
export function campaignPath(campaignId, status = "all") {
  const params = new URLSearchParams({ tab: "campaigns" });
  const id = normalizeObjectId(campaignId);
  const filter = normalizeWhatsAppStatusFilter(status);
  if (id) params.set("campaign", id);
  if (id && filter !== "all") params.set("status", filter);
  return `/dashboard/admin/whatsapp?${params}`;
}

/** Remplace la ligne de même identifiant ; liste inchangée si elle n'y est pas. */
export function replaceById(rows = [], row) {
  const id = String(row?._id ?? "");
  return rows.some((entry) => String(entry._id) === id)
    ? rows.map((entry) => (String(entry._id) === id ? row : entry))
    : rows;
}

/* ── Campagnes ──────────────────────────────────────────────────────────── */
/** Compteurs cumulés (un message lu compte aussi comme envoyé et délivré). */
export function campaignTotals(campaign) {
  return { ...EMPTY_TOTALS, ...(campaign?.totals || {}) };
}

/** Parts de la barre d'une ligne : lus, délivrés non lus, envoyés non délivrés, reste. */
export function campaignSegments(campaign) {
  const totals = campaignTotals(campaign);
  return [
    { key: "read", value: totals.read },
    { key: "delivered", value: totals.delivered - totals.read },
    { key: "sent", value: totals.sent - totals.delivered },
    { key: "rest", value: totals.recipients - totals.sent },
  ].filter((part) => part.value > 0);
}

/** Pourcentage entier ; 100 seulement si tout y est, 0 seulement s'il n'y a rien. */
export function percentOf(value, base) {
  if (!(base > 0)) return null;
  if (value <= 0) return 0;
  if (value >= base) return 100;
  return Math.min(99, Math.max(1, Math.round((value / base) * 100)));
}

/** Taux d'une étape par rapport à la précédente : fraction pour un petit groupe. */
export function stepRate(value, base) {
  if (!(base > 0)) return null;
  if (base < SMALL_GROUP) return { kind: "fraction", value, base };
  return { kind: "percent", percent: percentOf(value, base) };
}

const searchable = (value) => String(value ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

const CAMPAIGN_MATCH = {
  all: () => true,
  active: (campaign) => campaignTotals(campaign).pending > 0,
  failed: (campaign) => campaignTotals(campaign).failed > 0,
};

export function campaignFilterCounts(campaigns = []) {
  return Object.fromEntries(CAMPAIGN_FILTERS.map((key) => [key, campaigns.filter(CAMPAIGN_MATCH[key]).length]));
}

export function filterCampaigns(campaigns = [], { filter = "all", query = "" } = {}) {
  const text = searchable(query);
  return campaigns.filter((campaign) => (CAMPAIGN_MATCH[filter] || CAMPAIGN_MATCH.all)(campaign)
    && (!text || searchable(campaign.title).includes(text)));
}

/**
 * Bilan d'une relance : le serveur renvoie les messages remis en file, ceux
 * laissés de côté parce qu'ils ont peut-être été reçus, et tous les échecs qui
 * restent (failed) ; les autres ont été refusés par Meta après l'envoi.
 * failedBefore (compte affiché, peut dater de 30 s) ne sert que sans failed.
 */
export function retryOutcome(failedBefore, { requeued = 0, uncertain = 0, failed } = {}) {
  const remaining = Number.isFinite(failed) ? failed : Math.max((Number(failedBefore) || 0) - requeued, uncertain);
  return { requeued, uncertain, refused: Math.max(0, remaining - uncertain), remaining };
}

/** Faux dès que de nouveaux échecs arrivent : « Relancer les échecs » est proposé à nouveau. */
export function retryStillCurrent(outcome, failedNow) {
  return Boolean(outcome) && failedNow <= outcome.remaining;
}

/** Pages à redemander pour rafraîchir toutes les lignes déjà affichées. */
export function refreshPlan(shownCount) {
  const rows = Math.max(1, Math.ceil((Number(shownCount) || 0) / RECIPIENTS_PAGE_SIZE)) * RECIPIENTS_PAGE_SIZE;
  const limit = Math.min(RECIPIENTS_PAGE_MAX, rows);
  return { rows, limit, pages: Math.ceil(rows / limit) };
}

/** Statuts mis à jour sans changer l'ordre ni la longueur de la liste. */
export function mergeRecipients(rows = [], fresh = []) {
  const byId = new Map(fresh.map((row) => [String(row._id), row]));
  return rows.map((row) => byId.get(String(row._id)) || row);
}

export function appendRecipients(rows = [], next = []) {
  const known = new Set(rows.map((row) => String(row._id)));
  return [...rows, ...next.filter((row) => !known.has(String(row._id)))];
}

/** Ce qui bloque ou freine l'envoi, du plus grave au moins grave. */
export function sendingState(sending) {
  if (!sending?.enabled) return "off";
  if (sending.paused) return "paused";
  if (sending.throttledUntil) return "slow";
  if (sending.remaining === 0) return "full";
  return "on";
}

/* ── Désinscriptions ────────────────────────────────────────────────────── */
/** Date (ms) de la désinscription automatique d'un étudiant en attente, sinon null. */
export function pendingDeadline(student) {
  if (student?.status !== "pending") return null;
  const expires = Date.parse(student.pendingExpiresAt || "");
  if (!Number.isNaN(expires)) return expires;
  const since = Date.parse(student.pendingSince || "");
  return Number.isNaN(since) ? null : since + CONFIRMATION_WINDOW_MS;
}

/** Temps restant avant l'échéance ; ratio = part des 24 h encore disponible. */
export function remainingTime(deadline, now) {
  const left = Math.max(0, (Number(deadline) || 0) - now);
  const minutes = Math.floor(left / MINUTE_MS);
  return { hours: Math.floor(minutes / 60), minutes: minutes % 60, ratio: Math.min(1, left / CONFIRMATION_WINDOW_MS) };
}

const changedAt = (student) => Date.parse(student?.changedAt || "") || 0;

/** En attente d'abord (échéance la plus proche en haut), puis du plus récent au plus ancien. */
export function orderOptOuts(students = []) {
  return [...students].sort((a, b) => {
    const first = pendingDeadline(a);
    const second = pendingDeadline(b);
    if (first !== null && second !== null) return first - second;
    if (first !== null) return -1;
    if (second !== null) return 1;
    return changedAt(b) - changedAt(a);
  });
}

export function optOutFilterCounts(students = []) {
  return Object.fromEntries(OPT_OUT_FILTERS.map((key) => [
    key,
    key === "all" ? students.length : students.filter((student) => student.status === key).length,
  ]));
}

export function filterOptOuts(students = [], { filter = "all", query = "" } = {}) {
  const text = searchable(query);
  // Numéro : au moins deux chiffres et aucune lettre (« +216 22 », « 22 123 »).
  const digits = /\p{L}/u.test(text) ? "" : text.replace(/\D/g, "").replace(/^00/, "");
  return students.filter((student) => {
    if (filter !== "all" && student.status !== filter) return false;
    if (!text) return true;
    if (searchable(student.name).includes(text)) return true;
    return digits.length >= 2 && formatWhatsAppPhone(student.phone).replace(/\D/g, "").includes(digits);
  });
}

/** Résumé d'une ligne : comment l'étudiant est parti, ou comment il est revenu. */
export function optOutSummary(student) {
  if (student.status === "pending") return { kind: "pending" };
  const event = student.lastEvent;
  if (student.status === "unsubscribed") {
    return event?.action === "opt_out" && WHATSAPP_CONSENT_SOURCES.includes(event.source)
      ? { kind: "source", source: event.source }
      : { kind: "unknown" };
  }
  if (event?.action === "resubscribed" && event.adminName) return { kind: "admin", name: event.adminName };
  if (["resubscribed", "opt_out_cancelled", "opt_in"].includes(event?.action)) return { kind: "action", action: event.action };
  return { kind: "status", status: student.status };
}

/** Titre du détail : clé du texte et date du changement (null si elle n'est pas connue). */
export function optOutLead(student) {
  if (student.status === "pending") return { key: "pending", date: null };
  const date = student.changedAt || null;
  if (student.status === "unsubscribed" && date) return { key: "unsubscribed", date };
  const key = { resubscribed: "resubscribed", opt_out_cancelled: "kept", opt_in: "subscribed" }[student.lastEvent?.action];
  if (student.status === "subscribed" && key && date) return { key, date };
  return { key: "status", date: null };
}

/**
 * Ligne de la liste à partir de la fiche de consentement (GET …/consent), avec
 * les mêmes règles que le tableau de bord du serveur (dernier événement, date
 * la plus récente).
 */
export function optOutFromConsent(consent) {
  const student = consent?.student;
  if (!student?._id) return null;
  const event = consent.history?.[0] || null;
  const dates = [event?.createdAt, student.pendingSince, student.whatsappOptOutAt].filter(Boolean);
  return {
    _id: student._id,
    name: student.name || "",
    phone: student.phone || "",
    status: student.status,
    whatsappOptOutAt: student.whatsappOptOutAt || null,
    pendingSince: student.pendingSince || null,
    pendingExpiresAt: student.pendingExpiresAt || null,
    changedAt: dates.sort((a, b) => Date.parse(b) - Date.parse(a))[0] || null,
    lastEvent: event
      ? { action: event.action, source: event.source, adminName: event.adminName || "", createdAt: event.createdAt }
      : null,
  };
}

/* ── Dates ──────────────────────────────────────────────────────────────── */
/** Heure aujourd'hui, « Hier » (traduit par l'appelant), puis « 22 déc. ». */
export function shortDateLabel(value, now, language) {
  const diff = calendarDayDiff(value, now);
  if (Number.isNaN(diff)) return { kind: "none", text: "" };
  if (diff <= 0) return { kind: "time", text: formatClock(value, language) };
  if (diff === 1) return { kind: "yesterday", text: "" };
  const date = new Date(value);
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  return { kind: "date", text: formatDate(date, language, { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) }) };
}

function formatDate(value, language, options) {
  const date = new Date(value ?? Number.NaN);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(intlLocale(language), { numberingSystem: "latn", ...options }).format(date);
}

/** « 25 déc. 2026 ». */
export function formatDay(value, language) {
  return value ? formatDate(value, language, { day: "numeric", month: "short", year: "numeric" }) : "";
}

/** « 25 déc. 2026, 07:27 ». */
export function formatDayTime(value, language) {
  const day = formatDay(value, language);
  if (!day) return "";
  return `${day}${intlLocale(language).startsWith("ar") ? "، " : ", "}${formatClock(value, language)}`;
}
