import News from "../models/news.model.js";
import User from "../models/users.model.js";
import WhatsAppIncoming from "../models/whatsappIncoming.model.js";
import WhatsAppMessage from "../models/whatsappMessage.model.js";
import WhatsAppOutgoing from "../models/whatsappOutgoing.model.js";
import WhatsAppRateLimit from "../models/whatsappRateLimit.model.js";
import WhatsAppSendState from "../models/whatsappSendState.model.js";
import WhatsAppWebhookEvent from "../models/whatsappWebhookEvent.model.js";
import { normalizeWhatsAppPhone, storedPhoneMatcher } from "../utils/whatsappPhone.js";
import {
  WHATSAPP_CONSENT_MESSAGES,
  WHATSAPP_OPT_OUT_CONFIRM_NO_ID,
  WHATSAPP_OPT_OUT_CONFIRM_YES_ID,
  buildWhatsAppOptOutConfirmationPayload,
  buildWhatsAppTemplatePayload,
  buildWhatsAppTextPayload,
} from "../utils/whatsappPayload.js";
import { shouldApplyWhatsAppStatus } from "../utils/whatsappStatus.js";
import {
  expirePendingWhatsAppOptOuts,
  handleWhatsAppConsentReply,
  handleWhatsAppReplyStatus,
} from "./whatsappConsent.service.js";
import {
  applyWhatsAppOutgoingStatus,
  noteWhatsAppConsentOutcome,
  recordWhatsAppAutoReply,
  recordWhatsAppIncomingInInbox,
  sweepInterruptedWhatsAppOutgoingIfDue,
} from "./whatsappInbox.service.js";
import { processWhatsAppWebhookPayload, getWebhookEventKey } from "../utils/whatsappWebhook.js";
import {
  classifyWhatsAppError,
  isServiceWideWhatsAppError,
  parseWhatsAppApiError,
  safeToResendWhatsAppFilter,
  whatsappErrorKey,
} from "../utils/whatsappErrors.js";
import {
  isWhatsAppSendConfigured,
  redactWhatsAppToken,
  whatsappApiConfig,
  whatsappDailyLimit,
  whatsappRetryDelayMs,
} from "../utils/whatsappConfig.js";

const SEND_INTERVAL_MS = 50;
const MAX_ATTEMPTS = 8;
const CAMPAIGN_BATCH_SIZE = 250;
const WORK_BATCH_SIZE = 50;
const WORK_INTERVAL_MS = 1_000;
const CLAIM_LEASE_MS = 5 * 60_000;
const MAX_BACKOFF_MS = 60 * 60_000;
const DAILY_WINDOW_MS = 24 * 60 * 60_000;
const CAP_RECHECK_MS = 60_000;
const REQUEST_TIMEOUT_MS = 20_000;
const SEND_STATE_ID = "cloud-api";
const THROTTLE_BASE_MS = 30_000;
const THROTTLE_MAX_MS = 60 * 60_000;
const UNPUBLISHED_RECHECK_MS = 30 * 60_000;
const LEASE_SWEEP_INTERVAL_MS = 5 * 60_000;
const POST_SEND_UPDATE_TRIES = 3;
// Même erreur « terminale » sur N envois consécutifs, sans aucun succès :
// c'est la configuration qui est en cause, pas les destinataires → pause.
const TERMINAL_STREAK_LIMIT = 10;
// Demande d'arrêt en attente de confirmation : l'actualité est reportée.
const PENDING_OPT_OUT_RECHECK_MS = 15 * 60_000;
const PENDING_OPT_OUT_SWEEP_MS = 60_000;

let workerTimer;
let workerRunning = false;
let webhookTimer;
let webhookWorkerRunning = false;
let capRecheckAt = 0;
let capNoticeLogged = false;
let lastLeaseSweepAt = 0;
let terminalStreak = { key: "", count: 0 };
let lastPendingOptOutSweepAt = 0;
// Envois acceptés par Meta dont l'enregistrement a échoué (base indisponible) :
// rejoués avant tout nouvel envoi, tant que le processus tourne.
const acceptedSends = new Map();
// Refus de Meta dont l'enregistrement a échoué : rejoués de la même façon, pour
// qu'un refus certain ne finisse jamais en « envoi interrompu ».
const refusedSends = new Map();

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

/** Détails exploitables d'une erreur, sans jamais le token ni le corps de la requête. */
export function describeSendError(error) {
  const meta = error?.whatsapp || {};
  let localCode = "";
  if (typeof error?.code === "string") localCode = error.code;
  else if (typeof error?.cause?.code === "string") localCode = error.cause.code;
  else if (error?.name === "TimeoutError" || error?.name === "AbortError") localCode = "TIMEOUT";
  const message = meta.details && meta.details !== meta.message
    ? `${meta.message} — ${meta.details}`
    : meta.message || error?.message || "";
  return {
    httpStatus: meta.httpStatus ?? (Number.isInteger(error?.statusCode) ? error.statusCode : null),
    code: meta.code ?? null,
    subcode: meta.subcode ?? null,
    // Jamais le token, même si une erreur recopie un en-tête.
    message: redactWhatsAppToken(message).slice(0, 1000),
    fbtraceId: meta.fbtraceId || "",
    localCode,
  };
}

function logFailure(stage, error, details = {}) {
  const info = describeSendError(error);
  console.error("[whatsapp] Workflow failed", {
    stage,
    httpStatus: info.httpStatus ?? "",
    code: info.code ?? info.localCode ?? "",
    subcode: info.subcode ?? "",
    message: info.message,
    fbtraceId: info.fbtraceId,
    ...details,
  });
}

function clientBaseUrl() {
  return (process.env.CLIENT_URL || "http://localhost:5173").replace(/\/+$/, "");
}

/** Lien de l'actualité envoyé dans le modèle actualite_9antra (repris dans le fil de la messagerie). */
export function whatsappNewsUrl(newsId) {
  return `${clientBaseUrl()}/blog/${newsId}`;
}

export function isWhatsAppCloudSendingEnabled() {
  return isWhatsAppSendConfigured();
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

/** Créneau partagé de l'API Graph (débit commun à tous les envois) : à prendre avant chaque appel. */
export async function acquireGraphApiSlot() {
  await ensureRateLimitDocument();
  while (true) {
    const now = new Date();
    const slot = await WhatsAppRateLimit.findOneAndUpdate(
      { _id: "graph-api", nextSlotAt: { $lte: now } },
      { $set: { nextSlotAt: new Date(now.getTime() + SEND_INTERVAL_MS) } },
      { returnDocument: "after" },
    ).lean();
    if (slot) return;

    const rateLimit = await WhatsAppRateLimit.findById("graph-api").select("nextSlotAt").lean();
    const waitMs = Math.max(1, (rateLimit?.nextSlotAt?.getTime() || Date.now()) - Date.now());
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
}

// Erreur levée avant que la requête ne parte (payload ou en-têtes invalides).
function invalidRequestError(error) {
  const tagged = error instanceof Error ? error : new Error(String(error));
  tagged.code = "REQUEST_INVALID";
  return tagged;
}

export async function sendWhatsAppTemplate({ phone, title, url, fetchImpl = globalThis.fetch }) {
  let payload;
  try {
    payload = buildWhatsAppTemplatePayload({ to: phone, title, url });
  } catch (error) {
    throw invalidRequestError(error);
  }
  return postWhatsAppMessage(payload, fetchImpl);
}

// Messages de session (réponse à l'étudiant dans la fenêtre de 24 h).
export async function sendWhatsAppText(phone, body, fetchImpl = globalThis.fetch) {
  assertWhatsAppSendConfigured();
  await acquireGraphApiSlot();
  return postWhatsAppMessage(buildWhatsAppTextPayload({ to: phone, body }), fetchImpl);
}

export async function sendWhatsAppOptOutConfirmation(phone, fetchImpl = globalThis.fetch) {
  assertWhatsAppSendConfigured();
  await acquireGraphApiSlot();
  return postWhatsAppMessage(buildWhatsAppOptOutConfirmationPayload(phone), fetchImpl);
}

export function assertWhatsAppSendConfigured() {
  const { token, phoneNumberId } = whatsappApiConfig();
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
}

/**
 * Statut « lu » d'un message reçu (coches bleues chez l'étudiant). Meta
 * répond { success: true }, sans wamid. Le créneau Graph est pris ici.
 */
export async function sendWhatsAppReadReceipt(wamid, fetchImpl = globalThis.fetch) {
  assertWhatsAppSendConfigured();
  if (typeof wamid !== "string" || !wamid) throw invalidRequestError(new TypeError("A message ID is required."));
  await acquireGraphApiSlot();
  const { result } = await callWhatsAppMessagesApi(
    { messaging_product: "whatsapp", status: "read", message_id: wamid },
    fetchImpl,
  );
  if (result.success === false) {
    const error = new Error("WhatsApp Cloud API did not accept the read receipt.");
    error.code = "READ_RECEIPT_REJECTED";
    throw error;
  }
  return true;
}

/** Envoie un message à l'API Cloud ; renvoie son wamid. */
export async function postWhatsAppMessage(payload, fetchImpl = globalThis.fetch) {
  const { httpStatus, result } = await callWhatsAppMessagesApi(payload, fetchImpl);
  const wamid = result.messages?.[0]?.id;
  if (typeof wamid !== "string" || !wamid) {
    const error = new Error("WhatsApp Cloud API response did not contain a message ID.");
    error.statusCode = httpStatus;
    error.code = "WHATSAPP_MESSAGE_ID_MISSING";
    throw error;
  }
  return wamid;
}

/** POST /<phoneNumberId>/messages ; renvoie le corps JSON de la réponse (erreur levée sinon). */
async function callWhatsAppMessagesApi(payload, fetchImpl = globalThis.fetch) {
  const { token, phoneNumberId, apiVersion } = whatsappApiConfig();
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
  const headers = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
  try {
    // Mêmes contrôles que fetch (ex. token copié avec un caractère invisible),
    // mais avant l'envoi : l'erreur prouve que rien n'est parti. Le message
    // d'origine n'est jamais repris : il peut recopier la valeur (le token).
    new Headers(headers);
  } catch {
    throw invalidRequestError(new TypeError("WA_TOKEN contient un caractère interdit dans un en-tête HTTP (retour à la ligne, caractère invisible…) : recopiez-le sans espace ni caractère caché."));
  }
  let body;
  try {
    body = JSON.stringify(payload);
  } catch (error) {
    throw invalidRequestError(error);
  }
  const response = await fetchImpl(endpoint, {
    method: "POST",
    headers,
    body,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  let result;
  try {
    result = await response.json();
  } catch {
    result = {};
  }
  if (!response.ok) {
    // Le message de l'Error reste générique ; les détails de Meta (code,
    // sous-code, message, fbtrace_id) sont rangés à part pour la journalisation.
    const details = parseWhatsAppApiError(result, response.status);
    const error = new Error("WhatsApp Cloud API request failed.");
    error.statusCode = response.status;
    error.errorCode = details.code == null ? String(response.status) : String(details.code);
    error.whatsapp = details;
    throw error;
  }
  return { httpStatus: response.status, result: result && typeof result === "object" ? result : {} };
}

/* ── Pause globale ──────────────────────────────────────────────────────── */

function loadSendState() {
  return WhatsAppSendState.findById(SEND_STATE_ID).lean();
}

export async function getWhatsAppPauseState() {
  const state = await loadSendState();
  return state?.pausedAt ? state : null;
}

/** Attente globale après le n-ième incident de débit consécutif : 30 s, 1 min… plafonnée à 1 h. */
export function whatsappThrottleDelayMs(level) {
  const exponent = Math.max(0, Math.min(Number(level) - 1 || 0, 20));
  return Math.min(THROTTLE_MAX_MS, THROTTLE_BASE_MS * (2 ** exponent));
}

async function throttleWhatsAppSending(info) {
  const state = await loadSendState();
  const level = Math.min((state?.throttleLevel || 0) + 1, 20);
  const throttledUntil = new Date(Date.now() + whatsappThrottleDelayMs(level));
  await WhatsAppSendState.updateOne(
    { _id: SEND_STATE_ID },
    { $set: { throttledUntil, throttleLevel: level } },
    { upsert: true },
  );
  console.warn(`[whatsapp] Envoi ralenti jusqu'à ${throttledUntil.toISOString()} (limite de débit ou panne Meta, incident n° ${level}). Les messages restent en file sans perdre d'essai.`, {
    httpStatus: info.httpStatus ?? "",
    code: info.code ?? info.localCode ?? "",
    subcode: info.subcode ?? "",
    message: info.message,
    fbtraceId: info.fbtraceId,
  });
}

async function clearWhatsAppThrottle() {
  await WhatsAppSendState.updateOne(
    { _id: SEND_STATE_ID, throttleLevel: { $gt: 0 } },
    { $set: { throttleLevel: 0, throttledUntil: null } },
  );
}

async function pauseWhatsAppSending(info) {
  if (await getWhatsAppPauseState()) return;
  await WhatsAppSendState.updateOne(
    { _id: SEND_STATE_ID },
    {
      $set: {
        pausedAt: new Date(),
        pauseErrorCode: whatsappErrorKey(info).slice(0, 80),
        pauseErrorSubcode: info.subcode == null ? "" : String(info.subcode),
        pauseMessage: info.message.slice(0, 1000),
        pauseFbtraceId: info.fbtraceId.slice(0, 200),
      },
    },
    { upsert: true },
  );
  console.error("[whatsapp] Envoi suspendu : l'erreur concerne tous les messages (token, permission, template ou paiement). Les messages restent en file ; reprise depuis le tableau de bord WhatsApp ou au redémarrage.", {
    httpStatus: info.httpStatus ?? "",
    code: info.code ?? info.localCode ?? "",
    subcode: info.subcode ?? "",
    message: info.message,
    fbtraceId: info.fbtraceId,
  });
}

export async function resumeWhatsAppSending({ reason = "admin" } = {}) {
  const now = new Date();
  const previous = await WhatsAppSendState.findOneAndUpdate(
    { _id: SEND_STATE_ID, $or: [{ pausedAt: { $ne: null } }, { throttledUntil: { $gt: now } }] },
    { $set: { pausedAt: null, throttledUntil: null, throttleLevel: 0, resumedAt: now } },
  ).lean();
  if (!previous) return false;
  const cause = previous.pausedAt
    ? `une pause due à l'erreur ${previous.pauseErrorCode || "inconnue"}`
    : "un ralentissement (limite de débit Meta)";
  console.warn(`[whatsapp] Envoi repris (${reason}) après ${cause}.`);
  capRecheckAt = 0;
  terminalStreak = { key: "", count: 0 };
  return true;
}

/* ── Plafond glissant de 24 h (destinataires distincts) ─────────────────── */

// Destinataires contactés à l'initiative de 9antra dans les 24 dernières
// heures : actualités et modèles envoyés depuis la messagerie (les réponses
// libres dans la fenêtre de 24 h et les réponses automatiques n'en font pas partie).
async function recentRecipientPhones(now) {
  const since = new Date(now.getTime() - DAILY_WINDOW_MS);
  const [newsPhones, templatePhones] = await Promise.all([
    WhatsAppMessage.distinct("recipientPhone", {
      $or: [
        { sentAt: { $gte: since } },
        // Messages envoyés avant l'ajout de sentAt : updatedAt est une borne prudente.
        { sentAt: null, wamid: { $type: "string" }, updatedAt: { $gte: since } },
      ],
    }),
    WhatsAppOutgoing.distinct("phone", { kind: "template", sentAt: { $gte: since } }),
  ]);
  return [...new Set([...newsPhones, ...templatePhones])];
}

export async function loadDailyCapacity(now = new Date()) {
  const dailyLimit = whatsappDailyLimit();
  const phones = new Set(await recentRecipientPhones(now));
  let nextSlotAt = null;
  if (phones.size >= dailyLimit) {
    const since = new Date(now.getTime() - DAILY_WINDOW_MS);
    const [oldestNews, oldestTemplate] = await Promise.all([
      WhatsAppMessage.findOne({ sentAt: { $gte: since } }).sort({ sentAt: 1 }).select("sentAt").lean(),
      WhatsAppOutgoing.findOne({ kind: "template", sentAt: { $gte: since } }).sort({ sentAt: 1 }).select("sentAt").lean(),
    ]);
    const oldest = [oldestNews?.sentAt, oldestTemplate?.sentAt]
      .filter((date) => date instanceof Date)
      .sort((a, b) => a - b)[0];
    nextSlotAt = oldest ? new Date(oldest.getTime() + DAILY_WINDOW_MS) : null;
  }
  return { dailyLimit, phones, remaining: Math.max(0, dailyLimit - phones.size), nextSlotAt };
}

export async function getWhatsAppDailyUsage(now = new Date()) {
  const { dailyLimit, phones, remaining, nextSlotAt } = await loadDailyCapacity(now);
  return { dailyLimit, used: phones.size, remaining, nextSlotAt };
}

export async function getWhatsAppSendingStatus() {
  const [usage, state, pending] = await Promise.all([
    getWhatsAppDailyUsage(),
    loadSendState(),
    WhatsAppMessage.countDocuments({ status: { $in: ["pending", "sending"] } }),
  ]);
  const pause = state?.pausedAt ? state : null;
  return {
    enabled: isWhatsAppSendConfigured(),
    throttledUntil: state?.throttledUntil && state.throttledUntil > new Date() ? state.throttledUntil : null,
    paused: pause
      ? {
        pausedAt: pause.pausedAt,
        errorCode: pause.pauseErrorCode,
        errorSubcode: pause.pauseErrorSubcode,
        message: pause.pauseMessage,
        fbtraceId: pause.pauseFbtraceId,
      }
      : null,
    pending,
    ...usage,
  };
}

/* ── File d'envoi ───────────────────────────────────────────────────────── */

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

function dueMessageFilter(now) {
  return {
    attempts: { $lt: MAX_ATTEMPTS },
    $or: [
      { status: "pending", nextAttemptAt: { $lte: now } },
      // Bail expiré AVANT l'appel à Meta (sans marqueur) : renvoi sans risque.
      { status: "sending", claimedAt: { $lt: new Date(now.getTime() - CLAIM_LEASE_MS) }, sendStartedAt: null },
    ],
  };
}

/**
 * Filtre du prochain message à envoyer. Plafond atteint : seuls les
 * destinataires déjà contactés dans la fenêtre restent envoyables (ils ne
 * comptent pas une seconde fois) ; les autres attendent qu'une place se libère.
 */
export function buildWhatsAppClaimFilter(now, capacity) {
  const filter = dueMessageFilter(now);
  if (capacity.remaining > 0) return filter;
  if (!capacity.phones.size) return null;
  return { ...filter, recipientPhone: { $in: [...capacity.phones] } };
}

async function claimNextMessage(capacity) {
  const filter = buildWhatsAppClaimFilter(new Date(), capacity);
  if (!filter) return null;
  return WhatsAppMessage.findOneAndUpdate(
    filter,
    { $set: { status: "sending", claimedAt: new Date() }, $unset: { sendStartedAt: 1 }, $inc: { attempts: 1 } },
    { new: true, sort: { nextAttemptAt: 1 } },
  );
}

/**
 * Mise à jour d'un message après une erreur d'envoi.
 * - pause    : retour en file sans consommer l'essai, toute la file s'arrête ;
 * - retry    : nouvel essai après backoff, échec définitif après MAX_ATTEMPTS ;
 * - terminal : échec définitif immédiat.
 */
export function whatsappFailureUpdate(info, attempts, now = new Date()) {
  const decision = classifyWhatsAppError(info);
  const errorFields = {
    errorCode: whatsappErrorKey(info).slice(0, 80),
    errorMessage: String(info.message || "").slice(0, 1000),
  };
  if (decision === "pause" || decision === "throttle") {
    return {
      decision,
      outcome: decision === "pause" ? "paused" : "throttled",
      slowDown: decision === "throttle",
      update: {
        $set: { status: "pending", nextAttemptAt: now, ...errorFields },
        $inc: { attempts: -1 },
        $unset: { claimedAt: 1 },
      },
    };
  }
  // Incertain : peut-être reçu, donc jamais renvoyé ; la file ralentit quand même.
  const failed = decision === "terminal" || decision === "uncertain" || attempts >= MAX_ATTEMPTS;
  return {
    decision,
    outcome: failed ? "failed" : "retry",
    // Panne côté Meta / réseau : la file entière attend aussi, pour que chaque
    // message n'épuise pas ses essais pendant l'incident.
    slowDown: (decision === "retry" || decision === "uncertain") && isServiceWideWhatsAppError(info),
    update: {
      $set: {
        status: failed ? "failed" : "pending",
        nextAttemptAt: new Date(now.getTime() + whatsappRetryDelayMs(attempts)),
        ...(failed ? { statusUpdatedAt: now } : {}),
        ...errorFields,
      },
      $unset: { claimedAt: 1 },
    },
  };
}

function claimedBy(message) {
  return { _id: message._id, status: "sending", claimedAt: message.claimedAt };
}

async function writeWithRetry(write) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await write();
    } catch (error) {
      if (attempt >= POST_SEND_UPDATE_TRIES) throw error;
      await new Promise((resolve) => setTimeout(resolve, 250 * attempt));
    }
  }
}

// Rejoue les envois acceptés par Meta pas encore enregistrés. Filtre sur
// l'absence de wamid : sans effet si l'écriture avait en fait abouti, et
// corrige un message marqué SEND_INTERRUPTED entre-temps.
async function flushAcceptedSends() {
  for (const [key, entry] of acceptedSends) {
    await writeWithRetry(() => WhatsAppMessage.updateOne(
      { _id: entry.messageId, wamid: { $not: { $type: "string" } } },
      { $set: entry.fields, $unset: { claimedAt: 1 } },
    ));
    acceptedSends.delete(key);
  }
}

// Écriture après un envoi accepté par Meta : réessayée sur place, puis gardée
// en mémoire si la base reste indisponible (jamais de second envoi).
async function recordAcceptedSend(messageId, fields) {
  acceptedSends.set(String(messageId), { messageId, fields });
  await flushAcceptedSends();
}

// Rejoue les refus de Meta pas encore enregistrés. Le message est encore
// « sending » avec son marqueur (jamais réclamé de nouveau), ou déjà passé en
// SEND_INTERRUPTED par le balayage : le refus certain le remplace.
async function flushRefusedSends() {
  for (const [key, entry] of refusedSends) {
    await writeWithRetry(() => WhatsAppMessage.updateOne(
      {
        _id: entry.messageId,
        wamid: { $not: { $type: "string" } },
        $or: [
          { status: "sending", claimedAt: entry.claimedAt },
          { status: "failed", errorCode: "SEND_INTERRUPTED" },
        ],
      },
      entry.update,
    ));
    refusedSends.delete(key);
  }
}

async function recordRefusedSend(message, update) {
  refusedSends.set(String(message._id), { messageId: message._id, claimedAt: message.claimedAt, update });
  await flushRefusedSends();
}

// Remet le message en file sans consommer l'essai pris par la réclamation.
function releaseUpdate(fields = {}, nextAttemptAt = new Date()) {
  return {
    $set: { status: "pending", nextAttemptAt, ...fields },
    $inc: { attempts: -1 },
    $unset: { claimedAt: 1 },
  };
}

async function deliverMessage(message, capacity) {
  const [news, student] = await Promise.all([
    News.findById(message.news).select("_id title status").lean(),
    User.findOne({
      _id: message.student,
      ...eligibleStudentFilter,
    }).select("_id phone whatsappOptOutPendingAt").lean(),
  ]);
  if (news && news.status && news.status !== "published") {
    // Actualité repassée en brouillon (correction…) : on attend sa republication.
    await WhatsAppMessage.updateOne(
      claimedBy(message),
      releaseUpdate({}, new Date(Date.now() + UNPUBLISHED_RECHECK_MS)),
    );
    return { outcome: "postponed" };
  }
  if (news && student?.whatsappOptOutPendingAt) {
    // Demande d'arrêt en attente de confirmation : rien n'est envoyé. Le
    // message part après « Non, continuer », il est ignoré après l'arrêt.
    await WhatsAppMessage.updateOne(
      claimedBy(message),
      releaseUpdate({}, new Date(Date.now() + PENDING_OPT_OUT_RECHECK_MS)),
    );
    return { outcome: "postponed" };
  }
  const phone = student ? normalizeWhatsAppPhone(student.phone) : null;
  if (!news || !phone) {
    await WhatsAppMessage.updateOne(
      claimedBy(message),
      { $set: { status: "skipped", statusUpdatedAt: new Date(), errorCode: "", errorMessage: "" }, $unset: { claimedAt: 1 } },
    );
    return { outcome: "skipped" };
  }
  if (capacity && capacity.remaining <= 0 && !capacity.phones.has(phone)) {
    // Plafond atteint et numéro changé depuis la mise en file : ce serait un
    // nouveau destinataire. Le message attend une place libre.
    await WhatsAppMessage.updateOne(claimedBy(message), releaseUpdate({ recipientPhone: phone }));
    return { outcome: "deferred" };
  }

  // Créneau de débit pris avant le marqueur : une erreur de base ici laisse le
  // message réclamable (rien n'est parti).
  await acquireGraphApiSlot();
  // Juste avant l'appel à Meta. Au-delà, un envoi interrompu (arrêt du
  // processus) a peut-être abouti : il ne sera pas renvoyé automatiquement.
  const marked = await WhatsAppMessage.updateOne(claimedBy(message), { $set: { sendStartedAt: new Date() } });
  if (marked?.matchedCount === 0) return { outcome: "lost-claim" };

  let wamid;
  try {
    wamid = await sendWhatsAppTemplate({
      phone,
      title: news.title,
      url: whatsappNewsUrl(news._id),
    });
  } catch (error) {
    const info = describeSendError(error);
    const { decision, outcome, update, slowDown } = whatsappFailureUpdate(info, message.attempts);
    logFailure("send-message", error, {
      messageId: String(message._id),
      newsId: String(message.news),
      attempt: message.attempts,
      decision: outcome,
    });
    // La pause / le ralentissement ne dépendent pas de l'écriture du message.
    let writeError = null;
    try {
      await recordRefusedSend(message, update);
    } catch (error) {
      writeError = error;
    }
    if (outcome === "paused") await pauseWhatsAppSending(info);
    else if (slowDown) await throttleWhatsAppSending(info);
    if (writeError) throw writeError;
    return { outcome, slowDown, terminal: decision === "terminal", info };
  }

  const sentAt = new Date();
  await recordAcceptedSend(message._id, {
    recipientPhone: phone,
    wamid,
    status: "sent",
    sentAt,
    statusUpdatedAt: sentAt,
    errorCode: "",
    errorMessage: "",
  });
  return { outcome: "sent", phone };
}

// Messages restés « sending » après un arrêt du processus (bail expiré) :
// - interrompus pendant l'appel à Meta : peut-être reçus → échec
//   SEND_INTERRUPTED, jamais renvoyés (ni automatiquement ni par « Relancer ») ;
// - interrompus avant l'appel, au dernier essai : échec LEASE_EXPIRED
//   (les autres sont simplement repris par la file).
async function expireAbandonedClaims(now) {
  if (now.getTime() - lastLeaseSweepAt < LEASE_SWEEP_INTERVAL_MS) return;
  lastLeaseSweepAt = now.getTime();
  const expired = { status: "sending", claimedAt: { $lt: new Date(now.getTime() - CLAIM_LEASE_MS) } };
  await WhatsAppMessage.updateMany(
    { ...expired, sendStartedAt: { $ne: null } },
    {
      $set: {
        status: "failed",
        statusUpdatedAt: now,
        errorCode: "SEND_INTERRUPTED",
        errorMessage: "Envoi interrompu pendant l'appel à Meta : le message a peut-être été reçu, il n'est pas renvoyé.",
      },
      $unset: { claimedAt: 1 },
    },
  );
  await WhatsAppMessage.updateMany(
    { ...expired, sendStartedAt: null, attempts: { $gte: MAX_ATTEMPTS } },
    {
      $set: {
        status: "failed",
        statusUpdatedAt: now,
        errorCode: "LEASE_EXPIRED",
        errorMessage: "Dernier essai interrompu avant l'appel à Meta (redémarrage).",
      },
      $unset: { claimedAt: 1 },
    },
  );
}

/**
 * Remet en file les messages d'une actualité dont l'échec prouve que Meta ne
 * les a pas acceptés (erreur Graph, connexion jamais établie, envoi coupé…) :
 * après une pause corrigée trop tard, une panne longue… Les échecs incertains
 * (délai dépassé, envoi interrompu, réponse sans identifiant) ne sont pas
 * renvoyés : le message a peut-être déjà été reçu. L'éligibilité est
 * revérifiée à l'envoi (désinscrits ignorés).
 */
export async function requeueFailedWhatsAppMessages(newsId) {
  const failedWithoutWamid = { news: newsId, status: "failed", wamid: { $not: { $type: "string" } } };
  const result = await WhatsAppMessage.updateMany(
    { ...failedWithoutWamid, ...safeToResendWhatsAppFilter() },
    {
      $set: { status: "pending", attempts: 0, nextAttemptAt: new Date(), statusUpdatedAt: new Date(), errorCode: "", errorMessage: "" },
      $unset: { claimedAt: 1, sendStartedAt: 1 },
    },
  );
  // Échecs restants : incertains, puis tous (avec ceux refusés par Meta après l'envoi).
  const [uncertain, failed] = await Promise.all([
    WhatsAppMessage.countDocuments(failedWithoutWamid),
    WhatsAppMessage.countDocuments({ news: newsId, status: "failed" }),
  ]);
  capRecheckAt = 0;
  return { requeued: result.modifiedCount || 0, uncertain, failed };
}

// Même erreur terminale sur TERMINAL_STREAK_LIMIT envois de suite : pause.
async function noteTerminalFailure(result) {
  const key = whatsappErrorKey(result.info);
  terminalStreak = terminalStreak.key === key
    ? { key, count: terminalStreak.count + 1 }
    : { key, count: 1 };
  if (terminalStreak.count < TERMINAL_STREAK_LIMIT) return false;
  const count = terminalStreak.count;
  terminalStreak = { key: "", count: 0 };
  await pauseWhatsAppSending({
    ...result.info,
    message: `${count} échecs consécutifs avec la même erreur (${result.info.message || key}). Après correction, reprenez l'envoi puis utilisez « Relancer les échecs ».`,
  });
  return true;
}

async function noteDailyCap(capacity) {
  if (capacity.remaining > 0) {
    capNoticeLogged = false;
    return;
  }
  if (capNoticeLogged) return;
  const waiting = await WhatsAppMessage.countDocuments({ status: "pending" });
  if (!waiting) return;
  capNoticeLogged = true;
  const resume = capacity.nextSlotAt ? ` Reprise vers ${capacity.nextSlotAt.toISOString()}.` : "";
  console.warn(`[whatsapp] Plafond de ${capacity.dailyLimit} destinataires / 24 h atteint : ${waiting} message(s) en attente, l'envoi est étalé.${resume}`);
}

async function processWhatsAppMessages() {
  if (workerRunning) return;
  workerRunning = true;
  try {
    // D'abord les envois acceptés ou refusés mais pas encore enregistrés.
    await flushAcceptedSends();
    await flushRefusedSends();
    await expirePendingOptOutsIfDue();
    await sweepInterruptedRepliesIfDue();
    await queueEligibleCampaigns();
    if (!isWhatsAppSendConfigured()) return;
    const now = new Date();
    await expireAbandonedClaims(now);
    if (Date.now() < capRecheckAt) return;
    const state = await loadSendState();
    if (state?.pausedAt) return;
    if (state?.throttledUntil && state.throttledUntil > now) return;
    if (!(await WhatsAppMessage.exists(dueMessageFilter(now)))) return;

    const capacity = await loadDailyCapacity(now);
    let throttleCleared = !(state?.throttleLevel > 0);
    for (let index = 0; index < WORK_BATCH_SIZE; index += 1) {
      const message = await claimNextMessage(capacity);
      if (!message) break;
      const result = await deliverMessage(message, capacity);
      if (result.outcome === "failed" && result.terminal && (await noteTerminalFailure(result))) break;
      if (result.outcome === "sent") {
        terminalStreak = { key: "", count: 0 };
        if (!capacity.phones.has(result.phone)) {
          capacity.phones.add(result.phone);
          capacity.remaining = Math.max(0, capacity.remaining - 1);
        }
        if (!throttleCleared) {
          await clearWhatsAppThrottle();
          throttleCleared = true;
        }
      }
      if (result.outcome === "paused" || result.slowDown) break;
    }
    capRecheckAt = capacity.remaining > 0 ? 0 : Date.now() + CAP_RECHECK_MS;
    await noteDailyCap(capacity);
  } catch (error) {
    logFailure("worker", error);
  } finally {
    workerRunning = false;
  }
}

/* ── Webhook ────────────────────────────────────────────────────────────── */

// Retrouve le compte quel que soit le format enregistré (« +216 22 345 678 »,
// « 22345678 », « 216-22-345-678 »…) : les anciens comptes ont gardé le
// numéro tel qu'il a été saisi.
export function phoneLookup(phone) {
  return {
    role: "étudiant",
    phone: storedPhoneMatcher(phone) || { $in: [] },
  };
}

// Réponses de la messagerie restées « en cours d'envoi » (arrêt du processus
// pendant l'appel à Meta) : une fois par minute, sans bloquer les envois.
async function sweepInterruptedRepliesIfDue(now = new Date()) {
  try {
    const swept = await sweepInterruptedWhatsAppOutgoingIfDue(now);
    if (swept) console.warn(`[whatsapp] ${swept} réponse(s) de la messagerie interrompue(s) pendant l'envoi : marquée(s) en échec (peut-être reçue(s)), jamais renvoyée(s).`);
  } catch (error) {
    logFailure("sweep-inbox-replies", error);
  }
}

// Demandes d'arrêt restées 24 h sans réponse : désinscription (une fois par minute).
async function expirePendingOptOutsIfDue(now = new Date()) {
  if (now.getTime() - lastPendingOptOutSweepAt < PENDING_OPT_OUT_SWEEP_MS) return;
  lastPendingOptOutSweepAt = now.getTime();
  let expired = 0;
  try {
    expired = await expirePendingWhatsAppOptOuts(now);
  } catch (error) {
    // Sans bloquer les envois : nouvel essai à la minute suivante.
    logFailure("expire-opt-outs", error);
    return;
  }
  if (expired) console.warn(`[whatsapp] ${expired} demande(s) d'arrêt sans réponse depuis 24 h : désinscription appliquée.`);
}

const STATUS_WRITE_TRIES = 5;

async function applyMessageStatus(update) {
  let current = null;
  let applied = false;
  // Écriture conditionnelle : si un autre webhook a changé le statut entre la
  // lecture et l'écriture, on relit et on recompare (jamais de recul).
  for (let attempt = 0; attempt < STATUS_WRITE_TRIES && !applied; attempt += 1) {
    current = await WhatsAppMessage.findOne({ wamid: update.wamid })
      .select("_id status statusUpdatedAt")
      .lean();
    if (!current) {
      // Message de la messagerie (réponse d'un admin, modèle, réponse
      // automatique) et / ou réponse de session du parcours de désinscription
      // (question Oui / Non non remise → arrêt appliqué) : les deux sont traités.
      const outgoing = await applyWhatsAppOutgoingStatus(update);
      const sessionReply = await handleWhatsAppReplyStatus(update);
      if (outgoing || sessionReply) return;
      const error = new Error("Message status arrived before its wamid was stored.");
      error.code = "WHATSAPP_WAMID_NOT_FOUND";
      throw error;
    }
    // Webhooks dans le désordre : un statut ne recule jamais (read reste read).
    if (!shouldApplyWhatsAppStatus(current, update)) return;

    const result = await WhatsAppMessage.updateOne(
      { _id: current._id, status: current.status, statusUpdatedAt: current.statusUpdatedAt ?? null },
      {
        $set: {
          status: update.status,
          statusUpdatedAt: update.statusUpdatedAt,
          errorCode: update.errorCode,
          errorMessage: update.errorMessage || "",
        },
      },
    );
    applied = result.matchedCount > 0;
  }
  if (!applied) {
    const error = new Error("Message status kept changing while it was being updated.");
    error.code = "WHATSAPP_STATUS_CONTENTION";
    throw error;
  }
  if (update.status === "failed" && update.errorCode) {
    console.error("[whatsapp] Message refusé par Meta (webhook)", {
      messageId: String(current._id),
      code: update.errorCode,
      message: update.errorMessage || "",
    });
  }
}

// Étudiants enregistrés avec ce numéro (le plus ancien compte d'abord).
const PHONE_MATCH_LIMIT = 50;

export function findStudentsForWhatsAppPhone(phone) {
  return User.find(phoneLookup(phone))
    .select("_id name")
    .sort({ _id: 1 })
    .limit(PHONE_MATCH_LIMIT)
    .lean();
}

async function storeIncomingMessage(message) {
  const students = await findStudentsForWhatsAppPhone(message.phone);
  const result = await WhatsAppIncoming.updateOne(
    { wamid: message.wamid },
    {
      $setOnInsert: {
        wamid: message.wamid,
        phone: message.phone,
        text: message.text,
        messageType: message.messageType,
        receivedAt: message.receivedAt,
        optOut: message.optOut === true,
        consentReply: message.consentReply || null,
        student: students[0]?._id || null,
      },
    },
    { upsert: true },
  );
  return result;
}

// Réponses automatiques du parcours de désinscription : enregistrées dans la
// messagerie après un envoi réussi (sans jamais bloquer le parcours).
const consentSenders = {
  sendText: async (phone, body) => {
    const wamid = await sendWhatsAppText(phone, body);
    await recordWhatsAppAutoReply({ phone, text: body, wamid });
    return wamid;
  },
  sendOptOutConfirmation: async (phone) => {
    const wamid = await sendWhatsAppOptOutConfirmation(phone);
    await recordWhatsAppAutoReply({
      phone,
      text: WHATSAPP_CONSENT_MESSAGES.question,
      buttons: [
        { id: WHATSAPP_OPT_OUT_CONFIRM_YES_ID, title: WHATSAPP_CONSENT_MESSAGES.yesTitle },
        { id: WHATSAPP_OPT_OUT_CONFIRM_NO_ID, title: WHATSAPP_CONSENT_MESSAGES.noTitle },
      ],
      wamid,
    });
    return wamid;
  },
};

async function processWebhookEvent(event) {
  await processWhatsAppWebhookPayload(event.payload, {
    updateStatus: applyMessageStatus,
    recordIncoming: storeIncomingMessage,
    consentReply: async (message) => {
      const result = await handleWhatsAppConsentReply(message, consentSenders);
      // STOP d'un numéro sans étudiant : plus aucun modèle vers ce numéro.
      await noteWhatsAppConsentOutcome(message, result?.outcome);
      return result;
    },
    // Messagerie admin (conversation, non lus, cloche), après le consentement :
    // son issue décide du compteur. Idempotent par wamid ; un échec fait
    // rejouer l'événement sans refaire le parcours de consentement.
    afterIncoming: async (message) => recordWhatsAppIncomingInInbox(message, {
      students: await findStudentsForWhatsAppPhone(message.phone),
    }),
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
  // Un redémarrage suit en général un changement de configuration (nouveau
  // token…) : on reprend un envoi suspendu. Si l'erreur persiste, le premier
  // message remet la file en pause sans consommer d'essai.
  void resumeWhatsAppSending({ reason: "redémarrage" })
    .catch((error) => logFailure("resume-on-startup", error))
    .finally(() => processWhatsAppMessages());
  workerTimer = setInterval(() => void processWhatsAppMessages(), WORK_INTERVAL_MS);
  workerTimer.unref?.();
}

export function startWhatsAppWebhookWorker() {
  if (webhookTimer) return;
  void processWhatsAppWebhookEvents();
  webhookTimer = setInterval(() => void processWhatsAppWebhookEvents(), WORK_INTERVAL_MS);
  webhookTimer.unref?.();
}
