import mongoose from "mongoose";
import News from "../models/news.model.js";
import Notification from "../models/notification.model.js";
import User from "../models/users.model.js";
import WhatsAppConversation from "../models/whatsappConversation.model.js";
import WhatsAppIncoming from "../models/whatsappIncoming.model.js";
import WhatsAppMessage from "../models/whatsappMessage.model.js";
import WhatsAppOutgoing from "../models/whatsappOutgoing.model.js";
import { notificationI18n } from "./notification.service.js";
import {
  acquireGraphApiSlot,
  describeSendError,
  findStudentsForWhatsAppPhone,
  isWhatsAppCloudSendingEnabled,
  loadDailyCapacity,
  postWhatsAppMessage,
  sendWhatsAppReadReceipt,
  whatsappNewsUrl,
} from "./whatsappCloud.service.js";
import { buildWhatsAppTemplateMessage, findSendableWhatsAppTemplate } from "./whatsappTemplates.service.js";
import { accentInsensitivePattern } from "../utils/accentInsensitiveRegex.js";
import { escapeRegex } from "../utils/escapeRegex.js";
import { redactWhatsAppToken } from "../utils/whatsappConfig.js";
import { whatsappConsentStatus } from "../utils/whatsappConsent.js";
import {
  classifyWhatsAppError,
  isWhatsAppFailureSafeToResend,
  whatsappErrorKey,
} from "../utils/whatsappErrors.js";
import { buildWhatsAppTextPayload } from "../utils/whatsappPayload.js";
import { normalizeWhatsAppPhone } from "../utils/whatsappPhone.js";
import { formatTunisianPhoneFromWhatsApp } from "../utils/whatsappPhone.js";
import { shouldApplyWhatsAppStatus, whatsappStatusRank } from "../utils/whatsappStatus.js";
import { whatsappWindowState } from "../utils/whatsappWindow.js";

/* ── Messagerie WhatsApp de l'admin (« Conversations ») ──────────────────────
   - Une conversation par numéro qui nous a écrit (whatsapp_conversations) ;
     le fil fusionne les messages reçus, les actualités reçues par ce numéro
     et nos messages hors campagnes (réponses, modèles, réponses automatiques).
   - Réponse libre uniquement dans la fenêtre de 24 h ouverte par le dernier
     message REÇU ; au-delà, modèle APPROVED + UTILITY uniquement, jamais vers
     un étudiant désinscrit / en attente ni un numéro qui a écrit STOP.
   - Un message accepté par Meta n'est jamais renvoyé automatiquement ; la clé
     clientId du navigateur rend chaque envoi idempotent (double clic,
     nouvel essai après une coupure réseau).
   - Les clics STOP / Oui / Non (consentReply) apparaissent dans le fil mais ne
     comptent pas comme non lus et ne notifient pas. */

export const WHATSAPP_PHONE_PATTERN = /^216\d{8}$/;
const CLIENT_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
export const WHATSAPP_TEXT_MAX_LENGTH = 4096;
const PREVIEW_MAX_LENGTH = 200;
const LIST_PAGE_SIZE = 30;
const LIST_PAGE_MAX = 50;
const THREAD_PAGE_SIZE = 50;
const THREAD_PAGE_MAX = 100;
const SINCE_MAX = 200;
const SEARCH_MAX_LENGTH = 100;
const STUDENT_SEARCH_LIMIT = 10;
const SEND_INTERRUPTED_AFTER_MS = 2 * 60_000;
const SWEEP_INTERVAL_MS = 60_000;
const READ_RECEIPT_MAX_AGE_MS = 30 * 24 * 60 * 60_000;
const STATUS_WRITE_TRIES = 5;
const WRITE_TRIES = 3;
const NEWS_THREAD_STATUSES = ["sent", "delivered", "read", "failed"];
const OUTGOING_STATUSES = ["sending", "sent", "delivered", "read", "failed"];
const BUTTON_MESSAGE_TYPES = ["button", "interactive"];
const STUDENT_FIELDS = "_id name email phone whatsappOptIn whatsappOptOutPendingAt";
export const CONVERSATION_FILTERS = ["all", "unread", "unknown", "unsubscribed"];
// Modèle des actualités (voir utils/whatsappPayload.js) : boutons tels qu'affichés.
const NEWS_TEMPLATE_NAME = "actualite_9antra";
const NEWS_STOP_BUTTON = "Arreter les messages";
const NEWS_LINK_BUTTON = "Voir l'actualité";

let lastSweepAt = 0;

/* ── Erreurs ─────────────────────────────────────────────────────────────── */

/** Erreur métier : le contrôleur répond `status` avec { code, message, ...extra }. */
function inboxError(statusCode, code, message, extra = {}) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  error.payload = { code, message, ...extra };
  return error;
}

function assertPhone(phone) {
  if (typeof phone !== "string" || !WHATSAPP_PHONE_PATTERN.test(phone)) {
    throw inboxError(400, "PHONE_INVALID", "Numéro WhatsApp invalide (format attendu : 216XXXXXXXX).");
  }
}

function assertClientId(clientId) {
  if (typeof clientId !== "string" || !CLIENT_ID_PATTERN.test(clientId)) {
    throw inboxError(400, "CLIENT_ID_INVALID", "Identifiant d'envoi (clientId) invalide.");
  }
}

function conversationNotFound() {
  return inboxError(404, "CONVERSATION_NOT_FOUND", "Conversation introuvable.");
}

function sendingDisabled() {
  return inboxError(503, "SENDING_DISABLED", "L'envoi WhatsApp est désactivé sur le serveur.");
}

function parseDate(value, field) {
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) throw inboxError(400, "DATE_INVALID", `Date invalide (${field}).`);
  return date;
}

function positiveInteger(value, fallback, max) {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, max);
}

function isDuplicateKeyError(error) {
  const writeErrors = Array.isArray(error?.writeErrors) ? error.writeErrors : [];
  if (!writeErrors.length) return error?.code === 11000;
  return writeErrors.every((entry) => (entry?.code ?? entry?.err?.code) === 11000);
}

function logInboxFailure(stage, error, details = {}) {
  console.error("[whatsapp-inbox] Échec", {
    stage,
    code: error?.whatsapp?.code ?? error?.code ?? "",
    message: redactWhatsAppToken(error?.whatsapp?.message || error?.message || String(error)).slice(0, 500),
    ...details,
  });
}

// Écriture secondaire (aperçu, notification…) : jamais bloquante.
async function bestEffort(stage, write, details) {
  try {
    return await write();
  } catch (error) {
    logInboxFailure(stage, error, details);
    return undefined;
  }
}

async function writeWithRetry(write) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await write();
    } catch (error) {
      if (attempt >= WRITE_TRIES) throw error;
      await new Promise((resolve) => setTimeout(resolve, 200 * attempt));
    }
  }
}

function toPlain(doc) {
  return doc && typeof doc.toObject === "function" ? doc.toObject() : doc;
}

function sameId(a, b) {
  return String(a ?? "") === String(b ?? "");
}

/* ── Aperçus et vues ─────────────────────────────────────────────────────── */

export function conversationLink(phone) {
  return `/dashboard/admin/whatsapp?tab=conversations&phone=${phone}`;
}

function previewText(text) {
  return String(text || "").replace(/\s+/g, " ").trim().slice(0, PREVIEW_MAX_LENGTH);
}

/** Type d'un message reçu dans le fil : clic sur un bouton, pièce jointe ou texte. */
export function incomingMessageKind(messageType) {
  const type = String(messageType || "text");
  if (BUTTON_MESSAGE_TYPES.includes(type)) return "button";
  return type === "text" ? "text" : "media";
}

function adminName(admin) {
  return String(admin?.name || admin?.email || "").slice(0, 200);
}

function displayedStudentId(conversation) {
  return conversation?.linkedStudent || conversation?.student || null;
}

async function loadStudents(ids) {
  const unique = [...new Set(ids.filter(Boolean).map(String))];
  if (!unique.length) return new Map();
  const users = await User.find({ _id: { $in: unique.map((id) => new mongoose.Types.ObjectId(id)) } })
    .select(STUDENT_FIELDS)
    .lean();
  return new Map(users.map((user) => [String(user._id), user]));
}

function resolveStudent(conversation, users) {
  const linked = conversation.linkedStudent ? users.get(String(conversation.linkedStudent)) : null;
  // Étudiant lié supprimé depuis : retour à la correspondance automatique.
  const student = linked || (conversation.student ? users.get(String(conversation.student)) : null) || null;
  return { student, linked: Boolean(linked) };
}

// Raison (code stable, traduit par l'interface) qui interdit les modèles.
function templateBlockedReason(conversation, consentStatus) {
  if (consentStatus === "unsubscribed") return "unsubscribed";
  if (consentStatus === "pending") return "pending";
  if (conversation.optedOutAt) return "opted_out";
  return "";
}

function lastMessageView(lastMessage) {
  if (!lastMessage?.at) return null;
  return {
    direction: lastMessage.direction,
    kind: lastMessage.kind || "text",
    preview: lastMessage.preview || "",
    status: lastMessage.direction === "out" ? lastMessage.status || null : null,
    at: lastMessage.at,
  };
}

function conversationItem(conversation, users, now) {
  const { student, linked } = resolveStudent(conversation, users);
  const consentStatus = student ? whatsappConsentStatus(student) : null;
  const window = whatsappWindowState(conversation.lastIncomingAt, now);
  const blocked = templateBlockedReason(conversation, consentStatus);
  return {
    phone: conversation.phone,
    student: student
      ? { _id: student._id, name: student.name || "", email: student.email || "", consentStatus }
      : null,
    linked,
    linkedByName: linked ? conversation.linkedByName || "" : "",
    otherStudents: Math.max(0, Number(conversation.otherStudents) || 0),
    lastMessage: lastMessageView(conversation.lastMessage),
    lastMessageAt: conversation.lastMessageAt || null,
    lastIncomingAt: conversation.lastIncomingAt || null,
    windowExpiresAt: window.expiresAt,
    windowOpen: window.open,
    unreadCount: Math.max(0, Number(conversation.unreadCount) || 0),
    optedOut: Boolean(conversation.optedOutAt),
    canSendTemplate: !blocked,
    templateBlockedReason: blocked,
  };
}

export async function buildConversationItems(conversations, now = new Date()) {
  const users = await loadStudents(conversations.flatMap((item) => [item.linkedStudent, item.student]));
  return conversations.map((conversation) => conversationItem(conversation, users, now));
}

async function buildConversationItem(conversation, now = new Date()) {
  return (await buildConversationItems([conversation], now))[0];
}

function emptyMessage(fields) {
  return {
    mediaType: null,
    consentReply: null,
    template: null,
    buttons: [],
    status: null,
    statusAt: null,
    errorCode: "",
    errorMessage: "",
    uncertain: false,
    sentBy: null,
    clientId: null,
    ...fields,
  };
}

function incomingView(message) {
  const kind = incomingMessageKind(message.messageType);
  return emptyMessage({
    id: `in:${message.wamid}`,
    direction: "in",
    kind,
    text: message.text || "",
    mediaType: kind === "media" ? String(message.messageType || "") || null : null,
    consentReply: message.consentReply || null,
    at: message.receivedAt,
  });
}

function newsView(message, titles) {
  const url = whatsappNewsUrl(message.news);
  const title = titles.get(String(message.news)) || "";
  const failed = message.status === "failed";
  return emptyMessage({
    id: `news:${message._id}`,
    direction: "out",
    kind: "news",
    text: [title, url].filter(Boolean).join("\n"),
    template: {
      name: NEWS_TEMPLATE_NAME,
      buttons: [
        { type: "quick_reply", text: NEWS_STOP_BUTTON, url: "" },
        { type: "url", text: NEWS_LINK_BUTTON, url },
      ],
    },
    status: message.status,
    statusAt: message.statusUpdatedAt || message.sentAt || null,
    errorCode: failed ? message.errorCode || "" : "",
    errorMessage: failed ? message.errorMessage || "" : "",
    // Échec sans réponse claire de Meta (délai dépassé, envoi interrompu…).
    uncertain: failed && !message.wamid && !isWhatsAppFailureSafeToResend(message.errorCode || ""),
    at: message.sentAt || message.statusUpdatedAt || message.createdAt,
  });
}

export function outgoingMessageView(record) {
  const failed = record.status === "failed";
  return emptyMessage({
    id: `out:${record._id}`,
    direction: "out",
    kind: record.kind,
    text: record.text || "",
    template: record.kind === "template" && record.template
      ? {
        name: record.template.name,
        buttons: (record.template.buttons || []).map(({ type, text, url }) => ({ type, text: text || "", url: url || "" })),
      }
      : null,
    buttons: record.kind === "auto" ? (record.buttons || []).map(({ title }) => ({ title })) : [],
    status: record.status,
    statusAt: record.statusUpdatedAt || record.sentAt || null,
    errorCode: failed ? record.errorCode || "" : "",
    errorMessage: failed ? record.errorMessage || "" : "",
    uncertain: failed && record.uncertain === true,
    sentBy: record.sentBy ? { _id: record.sentBy, name: record.sentByName || "" } : null,
    clientId: record.clientId || null,
    at: record.createdAt,
  });
}

async function newsTitles(messages) {
  const ids = [...new Set(messages.map((message) => String(message.news)))];
  if (!ids.length) return new Map();
  const news = await News.find({ _id: { $in: ids.map((id) => new mongoose.Types.ObjectId(id)) } }).select("_id title").lean();
  return new Map(news.map((item) => [String(item._id), item.title || ""]));
}

function atTime(message) {
  return new Date(message.at).getTime() || 0;
}

function byAtAscending(a, b) {
  return atTime(a) - atTime(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/* ── Conversation : création et mises à jour ─────────────────────────────── */

async function upsertConversation(phone, update) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await WhatsAppConversation.findOneAndUpdate(
        { phone },
        update,
        { upsert: true, returnDocument: "before" },
      ).lean();
    } catch (error) {
      // Deux messages du même numéro traités en même temps : l'un des deux
      // insère, l'autre met à jour.
      if (error?.code !== 11000 || attempt >= 1) throw error;
    }
  }
}

// Dernier message reçu : $max sur la date, puis le wamid si ce message est le plus récent.
async function bumpLastIncoming(phone, at, wamid, before) {
  if (!wamid || (before?.lastIncomingAt && new Date(before.lastIncomingAt) > at)) return;
  await WhatsAppConversation.updateOne({ phone, lastIncomingAt: at }, { $set: { lastIncomingWamid: wamid } });
}

/** Aperçu de la liste : remplacé seulement par un message plus récent (ou de même date). */
// Réponse automatique au premier message d'un numéro : le parcours de
// consentement passe avant l'enregistrement dans la messagerie, la conversation
// peut donc ne pas encore exister.
async function ensureConversation(phone) {
  try {
    await WhatsAppConversation.updateOne({ phone }, { $setOnInsert: { phone } }, { upsert: true });
  } catch (error) {
    if (error?.code !== 11000) throw error;
  }
}

async function setConversationLastMessage(phone, lastMessage) {
  await WhatsAppConversation.updateOne(
    { phone, $or: [{ lastMessageAt: null }, { lastMessageAt: { $lte: lastMessage.at } }] },
    { $set: { lastMessage, lastMessageAt: lastMessage.at } },
  );
}

const RECENT_INCOMING_KEPT = 50;

// Issues où le parcours de consentement a réellement agi (ou répondu).
const CONSENT_HANDLED_OUTCOMES = new Set(["pending", "opted_out", "kept", "already_unsubscribed", "unchanged", "stale"]);

// Consentement traité automatiquement (STOP, Oui / Non à une demande en
// attente…) : affiché dans le fil, jamais compté. Un « oui » / « non » tapé
// sans demande en attente ou par un numéro inconnu est un message ordinaire.
function countsAsUnread(record) {
  const reply = record?.consentReply;
  if (!reply) return true;
  const outcome = record.consentOutcome || "";
  // STOP d'un numéro inconnu : arrêt enregistré sur la conversation.
  if (outcome === "unknown_number") return reply !== "opt_out";
  if (CONSENT_HANDLED_OUTCOMES.has(outcome)) return false;
  if (outcome === "ignored") return true;
  // Issue non enregistrée : un mot tapé reste un message, un clic de bouton non.
  return reply === "yes_word" || reply === "no_word";
}

// STOP d'un numéro sans étudiant (issue enregistrée par le parcours de consentement).
function isUnknownNumberOptOut(record) {
  return record?.consentReply === "opt_out" && record?.consentOutcome === "unknown_number";
}

// Compte le message une seule fois par conversation : la liste bornée des
// derniers wamids comptés fait office de garde (webhook rejoué → rien).
async function recordIncomingOnce(phone, wamid, update) {
  for (let attempt = 0; attempt < WRITE_TRIES; attempt += 1) {
    try {
      const before = await WhatsAppConversation.findOneAndUpdate(
        { phone, recentIncomingWamids: { $ne: wamid } },
        update,
        { upsert: true, returnDocument: "before" },
      ).lean();
      return { applied: true, before };
    } catch (error) {
      if (error?.code !== 11000) throw error;
      // La conversation existe : soit ce message y est déjà compté (rejeu),
      // soit un autre message du même numéro vient de la créer (on réessaie).
      if (await WhatsAppConversation.exists({ phone, recentIncomingWamids: wamid })) return { applied: false, before: null };
    }
  }
  throw new Error("La conversation n'a pas pu être mise à jour.");
}

/**
 * Message reçu par le webhook, APRÈS son enregistrement dans whatsapp_incoming
 * et le parcours de consentement (dont l'issue décide du compteur de non lus).
 * Fenêtre de 24 h, aperçu, étudiant, non lus et cloche : une seule fois par
 * wamid. Lève en cas d'échec pour que l'événement webhook soit rejoué (le
 * parcours de consentement, déjà traité, ne refait rien).
 */
export async function recordWhatsAppIncomingInInbox(message, { students = [] } = {}) {
  const record = await WhatsAppIncoming.findOne({ wamid: message.wamid })
    .select("consentReply consentOutcome inboxRecordedAt")
    .lean();
  if (record?.inboxRecordedAt) return { recorded: false };
  const phone = message.phone;
  const at = message.receivedAt instanceof Date ? message.receivedAt : new Date(message.receivedAt || Date.now());
  const unread = countsAsUnread(record || message);
  const { applied, before } = await recordIncomingOnce(phone, message.wamid, {
    $max: { lastIncomingAt: at, lastMessageAt: at },
    $set: { student: students[0]?._id || null, otherStudents: Math.max(0, students.length - 1) },
    $push: { recentIncomingWamids: { $each: [message.wamid], $slice: -RECENT_INCOMING_KEPT } },
    ...(unread ? { $inc: { unreadCount: 1 } } : {}),
  });
  if (applied) {
    await bumpLastIncoming(phone, at, message.wamid, before);
    if (!before?.lastMessageAt || new Date(before.lastMessageAt) <= at) {
      await WhatsAppConversation.updateOne(
        { phone, lastMessageAt: at },
        {
          $set: {
            lastMessage: {
              direction: "in",
              kind: incomingMessageKind(message.messageType),
              preview: previewText(message.text),
              status: null,
              at,
              ref: `in:${message.wamid}`,
            },
          },
        },
      );
    }
    // Conversation passée de « lue » à « non lue » : une notification par admin.
    if (unread && !(Number(before?.unreadCount) > 0)) {
      await notifyAdminsOfWhatsAppMessage({ phone, wamid: message.wamid, before, students });
    }
  }
  // STOP d'un numéro inconnu : plus aucun modèle (même si la conversation
  // n'existait pas encore quand le parcours de consentement a tourné).
  if (isUnknownNumberOptOut(record)) {
    await WhatsAppConversation.updateOne({ phone, optedOutAt: null }, { $set: { optedOutAt: at } });
  }
  await bestEffort("inbox-mark", () => WhatsAppIncoming.updateOne(
    { wamid: message.wamid },
    { $set: { inboxRecordedAt: new Date() } },
  ), { wamid: message.wamid });
  return { recorded: applied };
}

async function notifyAdminsOfWhatsAppMessage({ phone, wamid, before, students }) {
  await bestEffort("notify-admins", async () => {
    let name = students[0]?.name || "";
    if (before?.linkedStudent) {
      const linked = await User.findById(before.linkedStudent).select("name").lean();
      if (linked) name = linked.name || "";
    }
    const admins = await User.find({ role: "admin", isVerified: true, isActive: true }).select("_id").lean();
    if (!admins.length) return;
    const formattedPhone = formatTunisianPhoneFromWhatsApp(phone) || `+${phone}`;
    const docs = admins.map((admin) => ({
      userId: admin._id,
      title: "Nouveau message d'un étudiant",
      message: `${name || formattedPhone} vous a écrit.`,
      type: "info",
      link: conversationLink(phone),
      i18n: notificationI18n("whatsappMessage", { name, phone: formattedPhone }),
      dedupeKey: `wa-msg:${admin._id}:${wamid}`,
    }));
    try {
      await Notification.insertMany(docs, { ordered: false });
    } catch (error) {
      // Webhook rejoué : notifications déjà créées.
      if (!isDuplicateKeyError(error)) throw error;
    }
  }, { wamid });
}

/**
 * Issue du parcours de consentement : un STOP venu d'un numéro sans étudiant
 * (unknown_number) bloque les modèles vers ce numéro. Ne lève jamais.
 */
export async function noteWhatsAppConsentOutcome(message, outcome) {
  if (message?.consentReply !== "opt_out") return;
  await bestEffort("unknown-opt-out", async () => {
    let unknown = outcome === "unknown_number";
    if (outcome === "duplicate") {
      // Webhook rejoué : l'issue enregistrée la première fois fait foi.
      const record = await WhatsAppIncoming.findOne({ wamid: message.wamid }).select("consentOutcome").lean();
      unknown = record?.consentOutcome === "unknown_number";
    }
    if (!unknown) return;
    const at = message.receivedAt instanceof Date ? message.receivedAt : new Date();
    await WhatsAppConversation.updateOne({ phone: message.phone, optedOutAt: null }, { $set: { optedOutAt: at } });
  }, { wamid: message?.wamid });
}

/**
 * Réponse automatique du parcours de désinscription acceptée par Meta :
 * inscrite dans le fil (« Réponse automatique »). Ne lève jamais.
 */
export async function recordWhatsAppAutoReply({ phone, text, buttons = [], wamid }) {
  if (typeof wamid !== "string" || !wamid) return;
  await bestEffort("record-auto-reply", async () => {
    const now = new Date();
    const conversation = await WhatsAppConversation.findOne({ phone }).select("student linkedStudent").lean();
    let record;
    try {
      record = toPlain(await WhatsAppOutgoing.create({
        phone,
        student: displayedStudentId(conversation),
        kind: "auto",
        text: String(text || "").slice(0, WHATSAPP_TEXT_MAX_LENGTH),
        buttons,
        wamid,
        status: "sent",
        sendStartedAt: now,
        sentAt: now,
        statusUpdatedAt: now,
      }));
    } catch (error) {
      if (isDuplicateKeyError(error)) return;
      throw error;
    }
    await ensureConversation(phone);
    await setConversationLastMessage(phone, {
      direction: "out",
      kind: "auto",
      preview: previewText(text),
      status: "sent",
      at: record.createdAt || now,
      ref: `out:${record._id}`,
    });
  }, { wamid });
}

/**
 * Statut webhook d'un message de la messagerie (réponse, modèle, réponse
 * automatique). Mêmes règles que les actualités : jamais de recul (read reste
 * read, un failed après delivered / read est ignoré). Faux si le wamid n'est
 * pas un message de la messagerie.
 */
export async function applyWhatsAppOutgoingStatus(update) {
  if (!update?.wamid) return false;
  let current = null;
  let applied = false;
  for (let attempt = 0; attempt < STATUS_WRITE_TRIES && !applied; attempt += 1) {
    current = await WhatsAppOutgoing.findOne({ wamid: update.wamid })
      .select("_id phone status statusUpdatedAt")
      .lean();
    if (!current) return false;
    if (!shouldApplyWhatsAppStatus(current, update)) return true;
    const result = await WhatsAppOutgoing.updateOne(
      { _id: current._id, status: current.status, statusUpdatedAt: current.statusUpdatedAt ?? null },
      {
        $set: {
          status: update.status,
          statusUpdatedAt: update.statusUpdatedAt,
          errorCode: String(update.errorCode || "").slice(0, 80),
          errorMessage: redactWhatsAppToken(update.errorMessage || "").slice(0, 1000),
        },
      },
    );
    applied = result.matchedCount > 0;
  }
  if (!applied) {
    const error = new Error("Outgoing message status kept changing while it was being updated.");
    error.code = "WHATSAPP_STATUS_CONTENTION";
    throw error;
  }
  // Coches de l'aperçu, si ce message est encore le dernier de la conversation.
  const lower = OUTGOING_STATUSES.filter((status) => whatsappStatusRank(status) < whatsappStatusRank(update.status));
  await bestEffort("preview-status", () => WhatsAppConversation.updateOne(
    { phone: current.phone, "lastMessage.ref": `out:${current._id}`, "lastMessage.status": { $in: lower } },
    { $set: { "lastMessage.status": update.status } },
  ));
  if (update.status === "failed" && update.errorCode) {
    console.error("[whatsapp-inbox] Message refusé par Meta (webhook)", {
      outgoingId: String(current._id),
      code: update.errorCode,
      message: redactWhatsAppToken(update.errorMessage || ""),
    });
  }
  return true;
}

/** Envois restés « sending » plus de 2 min (arrêt pendant l'appel à Meta) : échec incertain. */
export async function sweepInterruptedWhatsAppOutgoing(now = new Date()) {
  const result = await WhatsAppOutgoing.updateMany(
    { status: "sending", sendStartedAt: { $lt: new Date(now.getTime() - SEND_INTERRUPTED_AFTER_MS) } },
    {
      $set: {
        status: "failed",
        statusUpdatedAt: now,
        errorCode: "SEND_INTERRUPTED",
        errorMessage: "Envoi interrompu pendant l'appel à Meta : le message a peut-être été reçu, il n'est pas renvoyé.",
        uncertain: true,
      },
    },
  );
  return Number(result?.modifiedCount) || 0;
}

/** Même balayage, au plus une fois par minute (appelé à chaque tour du worker). */
export async function sweepInterruptedWhatsAppOutgoingIfDue(now = new Date()) {
  if (now.getTime() - lastSweepAt < SWEEP_INTERVAL_MS) return 0;
  lastSweepAt = now.getTime();
  return sweepInterruptedWhatsAppOutgoing(now);
}

/**
 * Au démarrage : conversations manquantes reconstruites à partir des messages
 * déjà reçus (avant la messagerie). Idempotent, sans non lus ni notifications.
 */
export async function backfillWhatsAppConversations() {
  const groups = await WhatsAppIncoming.aggregate([
    // Même seconde (horodatage Meta) : le dernier enregistré l'emporte, comme en direct.
    { $sort: { phone: 1, receivedAt: -1, _id: -1 } },
    {
      $group: {
        _id: "$phone",
        receivedAt: { $first: "$receivedAt" },
        wamid: { $first: "$wamid" },
        text: { $first: "$text" },
        messageType: { $first: "$messageType" },
        // Dernier STOP d'un numéro sans étudiant (issue « unknown_number », ou
        // ancien message sans issue enregistrée et sans étudiant associé).
        unknownOptOutAt: {
          $max: {
            $cond: [
              {
                $and: [
                  { $or: [{ $eq: ["$consentReply", "opt_out"] }, { $eq: ["$optOut", true] }] },
                  {
                    $or: [
                      { $eq: ["$consentOutcome", "unknown_number"] },
                      { $and: [{ $eq: [{ $ifNull: ["$consentOutcome", ""] }, ""] }, { $eq: [{ $ifNull: ["$student", null] }, null] }] },
                    ],
                  },
                ],
              },
              "$receivedAt",
              null,
            ],
          },
        },
      },
    },
  ]).allowDiskUse(true);
  if (!groups.length) return { phones: 0, created: 0 };
  const existing = new Set(await WhatsAppConversation.distinct("phone"));
  let created = 0;
  for (const group of groups) {
    const phone = group._id;
    if (typeof phone !== "string" || !WHATSAPP_PHONE_PATTERN.test(phone)) continue;
    if (existing.has(phone)) {
      // Conversation déjà là : seul l'arrêt d'un numéro inconnu est rattrapé.
      if (group.unknownOptOutAt) {
        await WhatsAppConversation.updateOne({ phone, optedOutAt: null }, { $set: { optedOutAt: group.unknownOptOutAt } });
      }
      continue;
    }
    const students = await findStudentsForWhatsAppPhone(phone);
    try {
      const result = await WhatsAppConversation.updateOne(
        { phone },
        {
          $setOnInsert: {
            phone,
            student: students[0]?._id || null,
            otherStudents: Math.max(0, students.length - 1),
            lastIncomingAt: group.receivedAt,
            lastIncomingWamid: group.wamid || "",
            lastMessageAt: group.receivedAt,
            lastMessage: {
              direction: "in",
              kind: incomingMessageKind(group.messageType),
              preview: previewText(group.text),
              status: null,
              at: group.receivedAt,
              ref: `in:${group.wamid}`,
            },
            unreadCount: 0,
            optedOutAt: group.unknownOptOutAt || null,
          },
        },
        { upsert: true },
      );
      if (Number(result?.upsertedCount) > 0) created += 1;
    } catch (error) {
      // Créée entre-temps par le webhook : rien à faire.
      if (error?.code !== 11000) throw error;
    }
  }
  return { phones: groups.length, created };
}

/* ── Lecture : liste, conversation, fil ──────────────────────────────────── */

async function referencedStudentIds() {
  const [automatic, linked] = await Promise.all([
    WhatsAppConversation.distinct("student"),
    WhatsAppConversation.distinct("linkedStudent"),
  ]);
  const ids = new Map();
  for (const id of [...automatic, ...linked]) if (id) ids.set(String(id), id);
  return [...ids.values()];
}

// Conversations dont l'étudiant affiché (lié, sinon automatique) est dans `ids`.
function displayedStudentIn(ids) {
  return {
    $or: [
      { linkedStudent: { $in: ids } },
      { linkedStudent: null, student: { $in: ids } },
    ],
  };
}

async function unsubscribedCondition(referenced) {
  const unsubscribed = referenced.length
    ? await User.find({
      _id: { $in: referenced },
      whatsappOptOutPendingAt: null,
      whatsappOptIn: { $ne: true },
    }).select("_id").lean()
    : [];
  return {
    $or: [
      displayedStudentIn(unsubscribed.map((user) => user._id)),
      // Numéro sans étudiant qui a écrit STOP.
      { linkedStudent: null, student: null, optedOutAt: { $ne: null } },
    ],
  };
}

async function searchCondition(q, referenced) {
  const conditions = [];
  const digits = q.replace(/\D/g, "").replace(/^00/, "");
  if (digits.length >= 2) conditions.push({ phone: { $regex: new RegExp(digits) } });
  if (referenced.length) {
    const matching = await User.find({
      _id: { $in: referenced },
      name: { $regex: accentInsensitivePattern(q), $options: "i" },
    }).select("_id").lean();
    if (matching.length) conditions.push(displayedStudentIn(matching.map((user) => user._id)));
  }
  return conditions.length ? { $or: conditions } : { _id: null };
}

/** GET /conversations — liste triée par dernier message, filtres et recherche. */
export async function listWhatsAppConversations({ filter = "all", q = "", page = 1, limit = LIST_PAGE_SIZE, now = new Date() } = {}) {
  const selected = String(filter || "all");
  if (!CONVERSATION_FILTERS.includes(selected)) throw inboxError(400, "FILTER_INVALID", "Filtre invalide.");
  const search = String(q || "").trim().slice(0, SEARCH_MAX_LENGTH);
  const pageSize = positiveInteger(limit, LIST_PAGE_SIZE, LIST_PAGE_MAX);
  const pageNumber = positiveInteger(page, 1, 100_000);

  const referenced = await referencedStudentIds();
  const unsubscribed = await unsubscribedCondition(referenced);
  const conditions = {
    all: {},
    unread: { unreadCount: { $gt: 0 } },
    unknown: { linkedStudent: null, student: null },
    unsubscribed,
  };
  const parts = [conditions[selected]];
  if (search) parts.push(await searchCondition(search, referenced));
  const query = { $and: parts };

  const [conversations, total, all, unread, unknown, unsubscribedCount] = await Promise.all([
    WhatsAppConversation.find(query)
      .sort({ lastMessageAt: -1, _id: -1 })
      .skip((pageNumber - 1) * pageSize)
      .limit(pageSize)
      .lean(),
    WhatsAppConversation.countDocuments(query),
    WhatsAppConversation.countDocuments({}),
    WhatsAppConversation.countDocuments(conditions.unread),
    WhatsAppConversation.countDocuments(conditions.unknown),
    WhatsAppConversation.countDocuments(conditions.unsubscribed),
  ]);
  return {
    conversations: await buildConversationItems(conversations, now),
    page: pageNumber,
    limit: pageSize,
    total,
    counts: { all, unread, unknown, unsubscribed: unsubscribedCount },
    unreadConversations: unread,
  };
}

/** GET /unread-count — badge du menu (conversations avec au moins un non lu). */
export async function countUnreadWhatsAppConversations() {
  return WhatsAppConversation.countDocuments({ unreadCount: { $gt: 0 } });
}

/**
 * Conversation relue avec la correspondance automatique rafraîchie et le
 * dernier message reçu recalculé depuis whatsapp_incoming (filet de sécurité
 * pour la fenêtre de 24 h si une mise à jour du webhook a échoué).
 */
async function refreshConversation(phone) {
  const current = await WhatsAppConversation.findOne({ phone }).lean();
  if (!current) return null;
  const [students, latest] = await Promise.all([
    findStudentsForWhatsAppPhone(phone),
    WhatsAppIncoming.findOne({ phone }).sort({ receivedAt: -1, _id: -1 }).select("wamid receivedAt").lean(),
  ]);
  const update = {};
  const studentId = students[0]?._id || null;
  const otherStudents = Math.max(0, students.length - 1);
  if (!sameId(current.student, studentId) || (Number(current.otherStudents) || 0) !== otherStudents) {
    update.$set = { student: studentId, otherStudents };
  }
  const latestAt = latest?.receivedAt ? new Date(latest.receivedAt) : null;
  const newer = latestAt && (!current.lastIncomingAt || latestAt > new Date(current.lastIncomingAt));
  if (newer) update.$max = { lastIncomingAt: latestAt };
  if (!Object.keys(update).length) return current;
  const fresh = await WhatsAppConversation.findOneAndUpdate({ phone }, update, { returnDocument: "after" }).lean();
  if (newer) {
    await bumpLastIncoming(phone, latestAt, latest.wamid, current);
    if (fresh && new Date(fresh.lastIncomingAt).getTime() === latestAt.getTime()) fresh.lastIncomingWamid = latest.wamid;
  }
  return fresh || current;
}

/**
 * Numéro de la conversation de cet étudiant (la plus récente), null s'il ne nous
 * a jamais écrit : une actualité ne crée pas de conversation. Soit liée à la
 * main, soit celle de son numéro actuel : l'étudiant enregistré sur la
 * conversation peut dater d'avant un changement de numéro.
 */
export async function findStudentConversationPhone(student) {
  const conditions = [{ linkedStudent: student._id }];
  const phone = normalizeWhatsAppPhone(student.phone || "");
  if (phone) {
    // Numéro partagé par plusieurs comptes : la conversation est au nom du premier.
    const [owner] = await findStudentsForWhatsAppPhone(phone);
    if (sameId(owner?._id, student._id)) conditions.push({ phone, linkedStudent: null });
  }
  const conversation = await WhatsAppConversation.findOne({ $or: conditions })
    .sort({ lastMessageAt: -1, _id: -1 })
    .select("phone")
    .lean();
  return conversation?.phone || null;
}

/** GET /conversations/:phone */
export async function getWhatsAppConversation(phone, { now = new Date() } = {}) {
  assertPhone(phone);
  const conversation = await refreshConversation(phone);
  if (!conversation) throw conversationNotFound();
  return { conversation: await buildConversationItem(conversation, now) };
}

async function threadMessages(incoming, news, outgoing) {
  const titles = await newsTitles(news);
  return [
    ...incoming.map(incomingView),
    ...news.map((message) => newsView(message, titles)),
    ...outgoing.map((record) => outgoingMessageView(toPlain(record))),
  ];
}

/**
 * GET /conversations/:phone/messages
 * - par défaut / before : page la plus récente (ou plus ancienne que `before`),
 *   { conversation, messages, hasMore } ;
 * - since : tout ce qui a été créé ou modifié (statut) depuis `since`,
 *   { conversation, messages, serverTime }.
 * Messages triés par date croissante.
 */
export async function getWhatsAppConversationMessages(phone, { before, since, limit, now } = {}) {
  assertPhone(phone);
  const serverTime = now || new Date();
  const polling = since !== undefined && since !== null && since !== "";
  // Ouverture du fil (ou page plus ancienne) : étudiant associé et fenêtre de
  // 24 h recalculés ; le polling (since) se contente de l'état enregistré.
  const conversation = polling
    ? await WhatsAppConversation.findOne({ phone }).lean()
    : await refreshConversation(phone);
  if (!conversation) throw conversationNotFound();
  const item = await buildConversationItem(conversation, serverTime);

  if (polling) {
    const sinceDate = parseDate(since, "since");
    const changed = { updatedAt: { $gte: sinceDate } };
    const [incoming, news, outgoing] = await Promise.all([
      WhatsAppIncoming.find({ phone, ...changed }).sort({ updatedAt: 1 }).limit(SINCE_MAX).lean(),
      WhatsAppMessage.find({ recipientPhone: phone, status: { $in: NEWS_THREAD_STATUSES }, ...changed })
        .sort({ updatedAt: 1 })
        .limit(SINCE_MAX)
        .lean(),
      WhatsAppOutgoing.find({ phone, ...changed }).sort({ updatedAt: 1 }).limit(SINCE_MAX).lean(),
    ]);
    const messages = (await threadMessages(incoming, news, outgoing)).sort(byAtAscending);
    return { conversation: item, messages, serverTime };
  }

  const pageSize = positiveInteger(limit, THREAD_PAGE_SIZE, THREAD_PAGE_MAX);
  const beforeDate = before !== undefined && before !== null && before !== "" ? parseDate(before, "before") : null;
  const olderThan = (field) => (beforeDate ? { [field]: { $lt: beforeDate } } : {});
  const take = pageSize + 1;
  const [incoming, newsSent, newsWithoutSentAt, outgoing] = await Promise.all([
    WhatsAppIncoming.find({ phone, ...olderThan("receivedAt") }).sort({ receivedAt: -1, _id: -1 }).limit(take).lean(),
    WhatsAppMessage.find({
      recipientPhone: phone,
      status: { $in: NEWS_THREAD_STATUSES },
      sentAt: beforeDate ? { $lt: beforeDate } : { $type: "date" },
    }).sort({ sentAt: -1, _id: -1 }).limit(take).lean(),
    // Actualités sans sentAt : refusées avant d'être acceptées par Meta, ou
    // envoyées par l'ancienne version (avant l'ajout de sentAt).
    WhatsAppMessage.find({
      recipientPhone: phone,
      status: { $in: NEWS_THREAD_STATUSES },
      sentAt: null,
      ...(beforeDate
        ? { $or: [{ statusUpdatedAt: { $lt: beforeDate } }, { statusUpdatedAt: null, createdAt: { $lt: beforeDate } }] }
        : {}),
    }).sort({ statusUpdatedAt: -1, createdAt: -1, _id: -1 }).limit(take).lean(),
    WhatsAppOutgoing.find({ phone, ...olderThan("createdAt") }).sort({ createdAt: -1, _id: -1 }).limit(take).lean(),
  ]);
  const titles = await newsTitles([...newsSent, ...newsWithoutSentAt]);
  const sources = [
    incoming.map(incomingView),
    newsSent.map((message) => newsView(message, titles)),
    newsWithoutSentAt.map((message) => newsView(message, titles)),
    outgoing.map((record) => outgoingMessageView(toPlain(record))),
  ];
  // Une source « pleine » (take messages) peut en avoir d'autres plus anciens :
  // seuls les messages strictement plus récents que son plus ancien message lu
  // sont complets (même seconde comprise). Au-delà, page suivante.
  const fullSources = sources.filter((list) => list.length >= take);
  const floor = fullSources.length
    ? Math.max(...fullSources.map((list) => Math.min(...list.map(atTime))))
    : -Infinity;
  const merged = sources.flat()
    .filter((message) => !beforeDate || atTime(message) < beforeDate.getTime())
    .sort((x, y) => byAtAscending(y, x));
  const complete = merged.filter((message) => atTime(message) > floor);
  // Cas extrême (plus de take messages dans la même seconde) : on garde tout.
  const candidates = complete.length ? complete : merged;
  let end = Math.min(pageSize, candidates.length);
  // Messages de la même seconde (horodatage Meta) : jamais coupés entre deux
  // pages, sinon « before » sauterait ceux de l'autre côté de la limite.
  while (end > 0 && end < candidates.length && atTime(candidates[end]) === atTime(candidates[end - 1])) end += 1;
  const page = candidates.slice(0, end).reverse();
  return { conversation: item, messages: page, hasMore: merged.length > end || fullSources.length > 0 };
}

/* ── Lecture par l'admin ─────────────────────────────────────────────────── */

async function markAdminNotificationsRead(phone) {
  await bestEffort("notifications-read", async () => {
    const admins = await User.find({ role: "admin" }).select("_id").lean();
    if (!admins.length) return;
    await Notification.updateMany(
      { userId: { $in: admins.map((admin) => admin._id) }, isRead: false, link: conversationLink(phone) },
      { $set: { isRead: true } },
    );
  });
}

// Un seul statut « lu » par message reçu : la marque est posée avant l'appel
// (deux admins qui ouvrent le fil en même temps n'envoient qu'un statut) et
// retirée si Meta refuse, pour réessayer à la prochaine ouverture.
async function sendReadReceiptOnce(conversation, now, fetchImpl) {
  const wamid = conversation.lastIncomingWamid;
  if (!wamid || wamid === conversation.readReceiptWamid) return "skipped";
  const lastAt = conversation.lastIncomingAt ? new Date(conversation.lastIncomingAt) : null;
  if (!lastAt || now.getTime() - lastAt.getTime() > READ_RECEIPT_MAX_AGE_MS) return "skipped";
  if (!isWhatsAppCloudSendingEnabled()) return "skipped";
  const claimed = await WhatsAppConversation.findOneAndUpdate(
    { phone: conversation.phone, readReceiptWamid: { $ne: wamid } },
    { $set: { readReceiptWamid: wamid } },
    { returnDocument: "before" },
  ).lean();
  if (!claimed) return "skipped";
  try {
    await sendWhatsAppReadReceipt(wamid, fetchImpl);
    return "sent";
  } catch (error) {
    const info = describeSendError(error);
    console.error("[whatsapp-inbox] Statut « lu » refusé par Meta", {
      httpStatus: info.httpStatus ?? "",
      code: info.code ?? info.localCode ?? "",
      subcode: info.subcode ?? "",
      message: info.message,
      fbtraceId: info.fbtraceId,
    });
    await bestEffort("read-receipt-revert", () => WhatsAppConversation.updateOne(
      { phone: conversation.phone, readReceiptWamid: wamid },
      { $set: { readReceiptWamid: claimed.readReceiptWamid || "" } },
    ));
    return "failed";
  }
}

/** POST /conversations/:phone/read — non lus à zéro, cloche, statut « lu » chez Meta. */
export async function markWhatsAppConversationRead(phone, admin, { now = new Date(), fetchImpl = globalThis.fetch } = {}) {
  assertPhone(phone);
  const conversation = await WhatsAppConversation.findOneAndUpdate(
    { phone },
    { $set: { unreadCount: 0, lastReadAt: now, lastReadBy: admin?._id || null } },
    { returnDocument: "after" },
  ).lean();
  if (!conversation) throw conversationNotFound();
  await markAdminNotificationsRead(phone);
  const readReceipt = await sendReadReceiptOnce(conversation, now, fetchImpl);
  const current = readReceipt === "sent" ? { ...conversation, readReceiptWamid: conversation.lastIncomingWamid } : conversation;
  return { conversation: await buildConversationItem(current, now), readReceipt };
}

/* ── Envois de l'admin ───────────────────────────────────────────────────── */

function windowClosedFailure(record) {
  return record?.status === "failed" && record.errorCode === "131047";
}

async function findByClientId(phone, clientId) {
  return WhatsAppOutgoing.findOne({ phone, clientId }).lean();
}

function alreadySent(record) {
  return { statusCode: 200, message: outgoingMessageView(record), windowClosed: windowClosedFailure(record) };
}

async function recordAccepted(record, wamid, lastMessageKind) {
  const sentAt = new Date();
  // Aperçu d'abord : un statut webhook (delivered…) qui suit l'écriture du
  // wamid trouve alors déjà ce message comme dernier de la conversation.
  await bestEffort("preview-sent", () => setConversationLastMessage(record.phone, {
    direction: "out",
    kind: lastMessageKind,
    preview: previewText(record.text),
    status: "sent",
    at: record.createdAt,
    ref: `out:${record._id}`,
  }));
  const fields = { status: "sent", wamid, sentAt, statusUpdatedAt: sentAt, errorCode: "", errorMessage: "", uncertain: false };
  try {
    // Sans condition sur le statut : corrige aussi un SEND_INTERRUPTED posé entre-temps.
    await writeWithRetry(() => WhatsAppOutgoing.updateOne(
      { _id: record._id, wamid: { $not: { $type: "string" } } },
      { $set: fields },
    ));
  } catch (error) {
    // Message parti chez Meta mais non enregistré : jamais renvoyé (même clientId).
    logInboxFailure("record-accepted", error, { outgoingId: String(record._id) });
    throw error;
  }
  return { statusCode: 201, message: outgoingMessageView({ ...record, ...fields }), windowClosed: false };
}

async function recordFailed(record, error, lastMessageKind) {
  const info = describeSendError(error);
  const now = new Date();
  const fields = {
    status: "failed",
    statusUpdatedAt: now,
    errorCode: whatsappErrorKey(info).slice(0, 80),
    errorMessage: String(info.message || "").slice(0, 1000),
    // Délai dépassé, connexion coupée, réponse sans identifiant… : peut-être
    // reçu, jamais renvoyé automatiquement.
    uncertain: classifyWhatsAppError(info) === "uncertain"
      || !isWhatsAppFailureSafeToResend(whatsappErrorKey(info)),
  };
  console.error("[whatsapp-inbox] Envoi refusé ou interrompu", {
    outgoingId: String(record._id),
    kind: record.kind,
    httpStatus: info.httpStatus ?? "",
    code: info.code ?? info.localCode ?? "",
    subcode: info.subcode ?? "",
    message: info.message,
    fbtraceId: info.fbtraceId,
    uncertain: fields.uncertain,
  });
  await writeWithRetry(() => WhatsAppOutgoing.updateOne({ _id: record._id, status: "sending" }, { $set: fields }));
  await bestEffort("preview-failed", () => setConversationLastMessage(record.phone, {
    direction: "out",
    kind: lastMessageKind,
    preview: previewText(record.text),
    status: "failed",
    at: record.createdAt,
    ref: `out:${record._id}`,
  }));
  const failed = { ...record, ...fields };
  // 131047 : la fenêtre de 24 h s'est fermée pendant l'envoi.
  return { statusCode: 201, message: outgoingMessageView(failed), windowClosed: windowClosedFailure(failed) };
}

/**
 * Enregistre puis envoie un message de l'admin : « sending » → sent (wamid)
 * ou failed. Un clientId déjà utilisé renvoie le message existant (200).
 */
// Envois en cours (pas encore acceptés par Meta) : bornés dans le temps, les
// envois abandonnés étant ensuite repris ou marqués interrompus.
const IN_FLIGHT_MAX_AGE_MS = 15 * 60 * 1000;
const dailyLimitReached = (capacity) => inboxError(
  429,
  "DAILY_LIMIT",
  `Plafond de ${capacity.dailyLimit} destinataires par 24 h atteint : réessayez plus tard.`,
  { nextSlotAt: capacity.nextSlotAt },
);

// Modèle enregistré (« sending ») : le plafond compte aussi les actualités en
// cours d'envoi et les modèles enregistrés avant celui-ci, pour que deux
// envois simultanés ne prennent pas la même dernière place.
async function assertTemplateSlot(record, now) {
  const capacity = await loadDailyCapacity(now);
  if (capacity.phones.has(record.phone)) return;
  const recent = new Date(now.getTime() - IN_FLIGHT_MAX_AGE_MS);
  const [newsInFlight, templatesInFlight] = await Promise.all([
    WhatsAppMessage.distinct("recipientPhone", { status: "sending", sendStartedAt: { $gte: recent } }),
    WhatsAppOutgoing.distinct("phone", {
      kind: "template",
      status: "sending",
      sendStartedAt: { $gte: recent },
      _id: { $lt: record._id },
    }),
  ]);
  const reserved = new Set([...capacity.phones, ...newsInFlight, ...templatesInFlight]);
  if (reserved.has(record.phone)) return;
  if (reserved.size >= capacity.dailyLimit) {
    // Rien n'est parti : l'enregistrement est retiré (même clientId réutilisable plus tard).
    await WhatsAppOutgoing.deleteOne({ _id: record._id, status: "sending" });
    throw dailyLimitReached(capacity);
  }
}

async function deliverOutgoing({ phone, kind, fields, payload, clientId, admin, student, now = new Date() }) {
  let record;
  try {
    record = toPlain(await WhatsAppOutgoing.create({
      phone,
      student: student || null,
      kind,
      ...fields,
      clientId,
      status: "sending",
      sendStartedAt: new Date(),
      sentBy: admin?._id || null,
      sentByName: adminName(admin),
    }));
  } catch (error) {
    // Double clic : l'autre requête a déjà enregistré (et envoie) ce message.
    if (isDuplicateKeyError(error)) {
      const existing = await findByClientId(phone, clientId);
      if (existing) return alreadySent(existing);
    }
    throw error;
  }
  if (kind === "template") await assertTemplateSlot(record, now);
  let wamid;
  try {
    await acquireGraphApiSlot();
    wamid = await postWhatsAppMessage(payload);
  } catch (error) {
    return recordFailed(record, error, kind);
  }
  return recordAccepted(record, wamid, kind);
}

async function loadConversationForSend(phone) {
  const conversation = await refreshConversation(phone);
  if (!conversation) throw conversationNotFound();
  return conversation;
}

async function displayedStudent(conversation) {
  const users = await loadStudents([conversation.linkedStudent, conversation.student]);
  return resolveStudent(conversation, users).student;
}

/** POST /conversations/:phone/messages — réponse libre (fenêtre de 24 h ouverte). */
export async function sendWhatsAppConversationText({ phone, text, clientId, admin, now = new Date() }) {
  assertPhone(phone);
  assertClientId(clientId);
  const body = typeof text === "string" ? text.trim() : "";
  if (!body || body.length > WHATSAPP_TEXT_MAX_LENGTH) {
    throw inboxError(400, "TEXT_INVALID", `Le message doit contenir entre 1 et ${WHATSAPP_TEXT_MAX_LENGTH} caractères.`);
  }
  const existing = await findByClientId(phone, clientId);
  if (existing) return alreadySent(existing);

  const conversation = await loadConversationForSend(phone);
  if (!isWhatsAppCloudSendingEnabled()) throw sendingDisabled();
  // Couvre aussi les étudiants désinscrits / en attente : un texte libre
  // n'est possible qu'en réponse à un message qu'ils ont eux-mêmes envoyé.
  if (!whatsappWindowState(conversation.lastIncomingAt, now).open) {
    throw inboxError(409, "WINDOW_CLOSED", "La fenêtre de 24 h est fermée : envoyez un modèle approuvé.");
  }
  const student = await displayedStudent(conversation);
  return deliverOutgoing({
    phone,
    kind: "text",
    fields: { text: body },
    payload: buildWhatsAppTextPayload({ to: phone, body }),
    clientId,
    admin,
    student: student?._id || null,
  });
}

const RECIPIENT_BLOCKED_MESSAGES = {
  unsubscribed: "Étudiant désinscrit des messages WhatsApp : aucun modèle ne peut lui être envoyé. Répondez seulement à un message qu'il vous envoie (fenêtre de 24 h).",
  pending: "Demande d'arrêt en attente de confirmation : aucun modèle ne peut être envoyé à cet étudiant.",
  opted_out: "Ce numéro a demandé l'arrêt des messages (STOP) : aucun modèle ne peut lui être envoyé.",
};

/** POST /conversations/:phone/template — modèle approuvé (fenêtre ouverte ou fermée). */
export async function sendWhatsAppConversationTemplate({ phone, name, language, variables, clientId, admin, now = new Date(), fetchImpl = globalThis.fetch }) {
  assertPhone(phone);
  assertClientId(clientId);
  if (typeof name !== "string" || !name.trim() || name.length > 512 || typeof language !== "string" || !language.trim() || language.length > 20) {
    throw inboxError(400, "TEMPLATE_NOT_ALLOWED", "Modèle invalide.");
  }
  if (variables !== undefined && variables !== null && (typeof variables !== "object" || Array.isArray(variables))) {
    throw inboxError(400, "VARIABLES_INVALID", "Variables du modèle invalides.", { missing: [] });
  }
  const existing = await findByClientId(phone, clientId);
  if (existing) return alreadySent(existing);

  const conversation = await loadConversationForSend(phone);
  if (!isWhatsAppCloudSendingEnabled()) throw sendingDisabled();
  const student = await displayedStudent(conversation);
  const blocked = templateBlockedReason(conversation, student ? whatsappConsentStatus(student) : null);
  if (blocked) throw inboxError(403, "RECIPIENT_UNSUBSCRIBED", RECIPIENT_BLOCKED_MESSAGES[blocked], { reason: blocked });

  const template = await findSendableWhatsAppTemplate(name, language, { fetchImpl });
  if (!template) {
    throw inboxError(400, "TEMPLATE_NOT_ALLOWED", "Ce modèle n'est pas disponible : seuls les modèles approuvés par Meta de catégorie Utility peuvent être envoyés.");
  }
  const built = buildWhatsAppTemplateMessage(template, variables, phone);
  if (built.missing.length || !built.payload) {
    throw inboxError(400, "VARIABLES_INVALID", built.message || "Variables du modèle invalides.", { missing: built.missing });
  }
  // Message à l'initiative de 9antra : compte dans le plafond glissant de 24 h.
  const capacity = await loadDailyCapacity(now);
  if (!capacity.phones.has(phone) && capacity.remaining <= 0) throw dailyLimitReached(capacity);
  return deliverOutgoing({
    now,
    phone,
    kind: "template",
    fields: {
      text: built.text,
      template: { name: template.name, language: template.language, category: template.category, buttons: built.buttons },
    },
    payload: built.payload,
    clientId,
    admin,
    student: student?._id || null,
  });
}

/* ── Numéros inconnus : liaison à un étudiant ────────────────────────────── */

const PHONE_SEPARATORS = "[\\s\u00a0().+-]*";

/** GET /students?q= — étudiants par nom (sans accents), e-mail ou chiffres du numéro. */
export async function searchWhatsAppStudents(q) {
  const search = String(q || "").trim().slice(0, SEARCH_MAX_LENGTH);
  if (search.length < 2) return { students: [] };
  const conditions = [
    { name: { $regex: accentInsensitivePattern(search), $options: "i" } },
    { email: { $regex: escapeRegex(search), $options: "i" } },
  ];
  let digits = search.replace(/\D/g, "").replace(/^00/, "");
  // Indicatif saisi (« +216 50 111 », « 21650111222 ») : les anciens comptes
  // ont souvent le numéro sans indicatif.
  const international = /^\s*(?:\+|00)/.test(search);
  if (digits.startsWith("216") && (international || digits.length > 8)) digits = digits.slice(3);
  // Chiffres du numéro, quel que soit le format enregistré (« +216 22 345 678 »…).
  if (digits.length >= 2) conditions.push({ phone: { $regex: new RegExp(digits.split("").join(PHONE_SEPARATORS)) } });
  const students = await User.find({ role: "étudiant", $or: conditions })
    .select("_id name email phone")
    .sort({ name: 1, _id: 1 })
    .limit(STUDENT_SEARCH_LIMIT)
    .lean();
  return {
    students: students.map((student) => ({
      _id: student._id,
      name: student.name || "",
      email: student.email || "",
      phone: student.phone || "",
    })),
  };
}

/** POST /conversations/:phone/link — ne modifie jamais le profil de l'étudiant. */
export async function linkWhatsAppConversation(phone, studentId, admin, { now = new Date() } = {}) {
  assertPhone(phone);
  if (typeof studentId !== "string" || !/^[a-f\d]{24}$/i.test(studentId)) {
    throw inboxError(400, "STUDENT_INVALID", "Identifiant d'étudiant invalide.");
  }
  const student = await User.findOne({ _id: new mongoose.Types.ObjectId(studentId), role: "étudiant" }).select("_id").lean();
  if (!student) throw inboxError(404, "STUDENT_NOT_FOUND", "Étudiant introuvable.");
  const conversation = await WhatsAppConversation.findOneAndUpdate(
    { phone },
    { $set: { linkedStudent: student._id, linkedBy: admin?._id || null, linkedByName: adminName(admin), linkedAt: now } },
    { returnDocument: "after" },
  ).lean();
  if (!conversation) throw conversationNotFound();
  return { conversation: await buildConversationItem(conversation, now) };
}

/** DELETE /conversations/:phone/link */
export async function unlinkWhatsAppConversation(phone, { now = new Date() } = {}) {
  assertPhone(phone);
  const conversation = await WhatsAppConversation.findOneAndUpdate(
    { phone },
    { $set: { linkedStudent: null, linkedBy: null, linkedByName: "", linkedAt: null } },
    { returnDocument: "after" },
  ).lean();
  if (!conversation) throw conversationNotFound();
  return { conversation: await buildConversationItem(conversation, now) };
}
