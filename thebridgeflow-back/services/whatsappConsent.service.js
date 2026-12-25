import User from "../models/users.model.js";
import WhatsAppConsentEvent from "../models/whatsappConsentEvent.model.js";
import WhatsAppIncoming from "../models/whatsappIncoming.model.js";
import WhatsAppMessage from "../models/whatsappMessage.model.js";
import { PENDING_OPT_OUT_RESET, whatsappConsentStatus } from "../utils/whatsappConsent.js";
import { WHATSAPP_CONSENT_MESSAGES } from "../utils/whatsappPayload.js";
import { normalizeWhatsAppPhone, storedPhoneMatcher } from "../utils/whatsappPhone.js";
import { redactWhatsAppToken } from "../utils/whatsappConfig.js";

/* ── Désinscription WhatsApp avec confirmation ───────────────────────────────
   STOP / ARRET / bouton « Arreter les messages » → demande d'arrêt en attente
   et message interactif « Oui, arrêter » / « Non, continuer » (dans la fenêtre
   de 24 h ouverte par la réponse de l'étudiant) :
   - Oui (ou un second STOP)    → désinscrit, court message de confirmation ;
   - Non                        → reste abonné, court message ;
   - pas de réponse sous 24 h   → désinscrit (une demande d'arrêt est respectée) ;
   - confirmation impossible    → désinscrit directement.
   Pendant l'attente, aucune actualité n'est envoyée (messages reportés).
   Chaque changement est inscrit dans l'historique (whatsapp_consent_events). */

export const OPT_OUT_CONFIRMATION_WINDOW_MS = 24 * 60 * 60_000;
const EXPIRY_BATCH_SIZE = 200;
const HISTORY_LIMIT = 100;

const CONSENT_FIELDS = "_id name email phone whatsappOptIn whatsappOptInAt whatsappOptOutAt whatsappOptOutPendingAt whatsappOptOutPendingSource";

function logConsentFailure(stage, error, details = {}) {
  console.error("[whatsapp-consent] Échec", {
    stage,
    code: error?.whatsapp?.code ?? error?.code ?? "",
    message: redactWhatsAppToken(error?.whatsapp?.message || error?.message || String(error)),
    fbtraceId: error?.whatsapp?.fbtraceId || "",
    ...details,
  });
}

function httpError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

/** Inscrit un événement dans l'historique (sans jamais bloquer le changement d'état). */
export async function recordWhatsAppConsentEvent({ student, action, source, admin = null, adminName = "", incomingWamid }) {
  try {
    await WhatsAppConsentEvent.create({
      student,
      action,
      source,
      admin,
      adminName: String(adminName || "").slice(0, 200),
      ...(incomingWamid ? { incomingWamid } : {}),
    });
  } catch (error) {
    // Webhook rejoué : l'événement est déjà inscrit.
    if (error?.code !== 11000) logConsentFailure("history", error, { student: String(student), action, source });
  }
}

/**
 * Arrêt confirmé : les actualités encore en file pour cet étudiant (dont celles
 * reportées pendant l'attente) ne partiront plus, même s'il se réabonne avant
 * leur prochain passage. Sans bloquer le changement d'état.
 */
export async function skipQueuedWhatsAppNews(studentId) {
  try {
    await WhatsAppMessage.updateMany(
      { student: studentId, status: "pending" },
      { $set: { status: "skipped", statusUpdatedAt: new Date(), errorCode: "", errorMessage: "" }, $unset: { claimedAt: 1 } },
    );
  } catch (error) {
    logConsentFailure("skip-queued-news", error, { student: String(studentId) });
  }
}

function studentsForPhone(phone) {
  const matcher = storedPhoneMatcher(phone);
  if (!matcher) return [];
  return User.find({ role: "étudiant", phone: matcher })
    .select(`${CONSENT_FIELDS} +whatsappOptOutPendingWamid`)
    .lean();
}

async function optOutStudent(studentId, source, { incomingWamid, now = new Date() } = {}) {
  const updated = await User.findOneAndUpdate(
    { _id: studentId, $or: [{ whatsappOptIn: true }, { whatsappOptOutPendingAt: { $ne: null } }] },
    { $set: { whatsappOptIn: false, whatsappOptOutAt: now, ...PENDING_OPT_OUT_RESET } },
    { returnDocument: "after", projection: { _id: 1 } },
  ).lean();
  if (!updated) return false;
  await recordWhatsAppConsentEvent({ student: studentId, action: "opt_out", source, incomingWamid });
  await skipQueuedWhatsAppNews(studentId);
  return true;
}

async function requestOptOut(studentId, source, message, now) {
  const requestedAt = message.receivedAt instanceof Date && message.receivedAt < now ? message.receivedAt : now;
  const updated = await User.findOneAndUpdate(
    { _id: studentId, whatsappOptIn: true, whatsappOptOutPendingAt: null },
    {
      $set: {
        whatsappOptOutPendingAt: requestedAt,
        whatsappOptOutPendingSource: source,
        whatsappOptOutPendingWamid: message.wamid,
      },
    },
    { returnDocument: "after", projection: { _id: 1 } },
  ).lean();
  if (!updated) return false;
  await recordWhatsAppConsentEvent({ student: studentId, action: "opt_out_requested", source, incomingWamid: message.wamid });
  return true;
}

async function cancelOptOut(studentId, message) {
  const updated = await User.findOneAndUpdate(
    { _id: studentId, whatsappOptOutPendingAt: { $ne: null } },
    { $set: { ...PENDING_OPT_OUT_RESET } },
    { returnDocument: "after", projection: { _id: 1 } },
  ).lean();
  if (!updated) return false;
  await recordWhatsAppConsentEvent({ student: studentId, action: "opt_out_cancelled", source: "whatsapp_no", incomingWamid: message.wamid });
  return true;
}

// Une seule réponse par message reçu : la marque est posée avant l'envoi, un
// webhook rejoué ne répond donc jamais deux fois. Faux si l'envoi a échoué.
async function replyOnce(message, send) {
  const claimed = await WhatsAppIncoming.findOneAndUpdate(
    { wamid: message.wamid, replySentAt: null },
    { $set: { replySentAt: new Date() } },
    { returnDocument: "after", projection: { _id: 1 } },
  ).lean();
  if (!claimed) return true;
  let replyWamid;
  try {
    replyWamid = await send();
  } catch (error) {
    logConsentFailure("reply", error, { incomingWamid: message.wamid, consentReply: message.consentReply });
    return false;
  }
  if (typeof replyWamid === "string" && replyWamid) {
    try {
      await WhatsAppIncoming.updateOne({ wamid: message.wamid }, { $set: { replyWamid } });
    } catch (error) {
      logConsentFailure("reply-wamid", error, { incomingWamid: message.wamid });
    }
  }
  return true;
}

async function optOutAfterFailedConfirmation(studentIds, message, now) {
  return forEachStudent(
    studentIds.map((_id) => ({ _id })),
    (id) => optOutStudent(id, "confirmation_failed", { incomingWamid: message.wamid, now }),
  );
}

async function forEachStudent(students, action) {
  const changed = [];
  for (const student of students) {
    if (await action(student._id)) changed.push(student._id);
  }
  return changed;
}

// Issues qui traduisent une décision de l'étudiant (demande, arrêt, maintien).
const DECISION_OUTCOMES = ["pending", "opted_out", "kept"];

// Un message plus récent du même numéro a déjà été traité avec une décision :
// ce message-ci (rejoué ou arrivé en retard) ne doit pas la défaire.
async function isSupersededConsentMessage(message) {
  if (!(message.receivedAt instanceof Date)) return false;
  const newer = await WhatsAppIncoming.findOne({
    phone: message.phone,
    wamid: { $ne: message.wamid },
    receivedAt: { $gt: message.receivedAt },
    consentOutcome: { $in: DECISION_OUTCOMES },
  }).select("_id").lean();
  return Boolean(newer);
}

/**
 * Traite une réponse WhatsApp qui touche au consentement (voir
 * whatsappConsentReply). senders : { sendText(phone, body),
 * sendOptOutConfirmation(phone) } — envois de session vers Meta.
 * Idempotent par message reçu : une fois traité (consentHandledAt), un webhook
 * rejoué ne change plus rien, même si l'état de l'étudiant a changé depuis.
 */
export async function handleWhatsAppConsentReply(message, senders, now = new Date()) {
  if (!message?.consentReply) return { outcome: "ignored" };
  const record = await WhatsAppIncoming.findOne({ wamid: message.wamid }).select("consentHandledAt").lean();
  if (record?.consentHandledAt) return { outcome: "duplicate" };
  const result = await isSupersededConsentMessage(message)
    ? { outcome: "stale" }
    : await applyConsentReply(message, senders, now);
  try {
    await WhatsAppIncoming.updateOne(
      { wamid: message.wamid },
      { $set: { consentHandledAt: now, consentOutcome: result.outcome } },
    );
  } catch (error) {
    // Sans la marque, un rejeu retombe sur les gardes d'état ci-dessous.
    logConsentFailure("handled-mark", error, { incomingWamid: message.wamid });
  }
  return result;
}

async function applyConsentReply(message, senders, now) {
  const kind = message.consentReply;
  const students = await studentsForPhone(message.phone);
  if (!students.length) return { outcome: "unknown_number" };

  const pending = students.filter((student) => student.whatsappOptOutPendingAt);
  const subscribed = students.filter((student) => student.whatsappOptIn === true && !student.whatsappOptOutPendingAt);
  const reachable = [...pending, ...subscribed];
  const sendStopped = () => senders.sendText(message.phone, WHATSAPP_CONSENT_MESSAGES.stopped);

  if (kind === "opt_out") {
    const source = ["button", "interactive"].includes(message.messageType) ? "whatsapp_button" : "whatsapp_text";
    if (pending.length) {
      // Webhook rejoué : la demande ouverte par ce même message est déjà en
      // attente. La question n'est posée que si elle ne l'a pas encore été.
      const sameRequest = pending.filter((student) => student.whatsappOptOutPendingWamid === message.wamid);
      if (sameRequest.length) {
        if (await replyOnce(message, () => senders.sendOptOutConfirmation(message.phone))) return { outcome: "pending" };
        await optOutAfterFailedConfirmation(sameRequest.map((student) => student._id), message, now);
        return { outcome: "opted_out" };
      }
      // Second STOP pendant l'attente : la demande est confirmée.
      const changed = await forEachStudent(reachable, (id) => optOutStudent(id, source, { incomingWamid: message.wamid, now }));
      if (changed.length) await replyOnce(message, sendStopped);
      return { outcome: changed.length ? "opted_out" : "unchanged" };
    }
    if (!subscribed.length) return { outcome: "already_unsubscribed" };
    const requested = await forEachStudent(subscribed, (id) => requestOptOut(id, source, message, now));
    if (!requested.length) return { outcome: "unchanged" };
    const asked = await replyOnce(message, () => senders.sendOptOutConfirmation(message.phone));
    if (asked) return { outcome: "pending" };
    // Confirmation impossible (envoi coupé, token, fenêtre fermée…) : arrêt immédiat.
    await optOutAfterFailedConfirmation(requested, message, now);
    return { outcome: "opted_out" };
  }

  const yes = kind === "confirm_yes" || (kind === "yes_word" && pending.length > 0);
  const no = kind === "confirm_no" || (kind === "no_word" && pending.length > 0);

  if (yes) {
    const changed = await forEachStudent(reachable, (id) => optOutStudent(id, "whatsapp_yes", { incomingWamid: message.wamid, now }));
    if (changed.length) await replyOnce(message, sendStopped);
    return { outcome: changed.length ? "opted_out" : "already_unsubscribed" };
  }

  if (no) {
    if (pending.length) {
      const cancelled = await forEachStudent(pending, (id) => cancelOptOut(id, message));
      if (cancelled.length) await replyOnce(message, () => senders.sendText(message.phone, WHATSAPP_CONSENT_MESSAGES.continued));
      return { outcome: "kept" };
    }
    if (!subscribed.length) {
      // Réponse arrivée après l'expiration des 24 h : l'arrêt reste appliqué.
      await replyOnce(message, () => senders.sendText(message.phone, WHATSAPP_CONSENT_MESSAGES.alreadyStopped));
      return { outcome: "already_unsubscribed" };
    }
    await replyOnce(message, () => senders.sendText(message.phone, WHATSAPP_CONSENT_MESSAGES.continued));
    return { outcome: "kept" };
  }

  return { outcome: "ignored" };
}

/**
 * Statut webhook d'une réponse de session (question de confirmation, « C'est
 * noté »…). Ces messages ne sont pas dans whatsapp_messages. Vrai si le wamid
 * est l'une de ces réponses. Question de confirmation non remise (failed) :
 * la demande d'arrêt est appliquée tout de suite.
 */
export async function handleWhatsAppReplyStatus(update, now = new Date()) {
  if (!update?.wamid) return false;
  const incoming = await WhatsAppIncoming.findOne({ replyWamid: update.wamid })
    .select("wamid consentReply")
    .lean();
  if (!incoming) return false;
  if (update.status !== "failed") return true;
  logConsentFailure("reply-status", { code: update.errorCode, message: update.errorMessage }, { incomingWamid: incoming.wamid });
  if (incoming.consentReply === "opt_out") {
    const waiting = await User.find({
      whatsappOptOutPendingAt: { $ne: null },
      whatsappOptOutPendingWamid: incoming.wamid,
    }).select("_id").lean();
    await optOutAfterFailedConfirmation(waiting.map((student) => student._id), incoming, now);
  }
  return true;
}

/** Désinscrit les demandes d'arrêt restées sans réponse 24 h. */
export async function expirePendingWhatsAppOptOuts(now = new Date()) {
  const cutoff = new Date(now.getTime() - OPT_OUT_CONFIRMATION_WINDOW_MS);
  const expired = await User.find({ whatsappOptOutPendingAt: { $lte: cutoff } })
    .select("_id")
    .limit(EXPIRY_BATCH_SIZE)
    .lean();
  let count = 0;
  for (const { _id } of expired) {
    const updated = await User.findOneAndUpdate(
      { _id, whatsappOptOutPendingAt: { $lte: cutoff } },
      { $set: { whatsappOptIn: false, whatsappOptOutAt: now, ...PENDING_OPT_OUT_RESET } },
      { returnDocument: "after", projection: { _id: 1 } },
    ).lean();
    if (!updated) continue;
    count += 1;
    await recordWhatsAppConsentEvent({ student: _id, action: "opt_out", source: "timeout" });
    await skipQueuedWhatsAppNews(_id);
  }
  return count;
}

function consentView(student) {
  return {
    _id: student._id,
    name: student.name,
    email: student.email,
    phone: student.phone || "",
    status: whatsappConsentStatus(student),
    whatsappOptInAt: student.whatsappOptInAt || null,
    whatsappOptOutAt: student.whatsappOptOutAt || null,
    pendingSince: student.whatsappOptOutPendingAt || null,
    pendingSource: student.whatsappOptOutPendingAt ? student.whatsappOptOutPendingSource || "" : "",
    pendingExpiresAt: student.whatsappOptOutPendingAt
      ? new Date(new Date(student.whatsappOptOutPendingAt).getTime() + OPT_OUT_CONFIRMATION_WINDOW_MS)
      : null,
  };
}

/** Statut et historique du consentement WhatsApp d'un étudiant. */
export async function getWhatsAppStudentConsent(studentId) {
  const student = await User.findOne({ _id: studentId, role: "étudiant" }).select(CONSENT_FIELDS).lean();
  if (!student) throw httpError(404, "Étudiant introuvable.");
  const events = await WhatsAppConsentEvent.find({ student: student._id })
    .sort({ createdAt: -1, _id: -1 })
    .limit(HISTORY_LIMIT)
    .lean();
  return {
    student: consentView(student),
    history: events.map((event) => ({
      _id: event._id,
      action: event.action,
      source: event.source,
      adminName: event.adminName || "",
      createdAt: event.createdAt,
    })),
  };
}

/**
 * Réabonnement par un administrateur, uniquement à la demande de l'étudiant
 * (rappelé dans l'interface). L'administrateur et la date sont inscrits.
 */
export async function resubscribeWhatsAppStudentByAdmin(studentId, admin) {
  const student = await User.findOne({ _id: studentId, role: "étudiant" }).select(CONSENT_FIELDS).lean();
  if (!student) throw httpError(404, "Étudiant introuvable.");
  if (!normalizeWhatsAppPhone(student.phone || "")) {
    throw httpError(400, "Cet étudiant n'a pas de numéro mobile tunisien valide : il ne peut pas recevoir WhatsApp.");
  }
  if (whatsappConsentStatus(student) === "subscribed") throw httpError(409, "Cet étudiant est déjà abonné.");

  const now = new Date();
  // Demande en attente : l'étudiant était encore abonné, sa date d'accord est conservée.
  const set = student.whatsappOptIn === true
    ? { whatsappOptOutAt: null, ...PENDING_OPT_OUT_RESET }
    : { whatsappOptIn: true, whatsappOptInAt: now, whatsappOptOutAt: null, ...PENDING_OPT_OUT_RESET };
  // Mise à jour conditionnée à l'état lu : si l'étudiant vient de répondre Oui,
  // d'expirer ou de se réabonner seul, rien n'est écrit (409).
  const observed = student.whatsappOptIn === true
    ? { whatsappOptIn: true, whatsappOptOutPendingAt: { $ne: null } }
    : { whatsappOptIn: { $ne: true } };
  const updated = await User.findOneAndUpdate(
    { _id: student._id, ...observed },
    { $set: set },
    { returnDocument: "after", projection: CONSENT_FIELDS },
  ).lean();
  if (!updated) throw httpError(409, "Le statut de cet étudiant vient de changer : actualisez la page puis réessayez.");
  await recordWhatsAppConsentEvent({
    student: student._id,
    action: "resubscribed",
    source: "admin",
    admin: admin?._id || null,
    adminName: admin?.name || admin?.email || "",
  });
  return getWhatsAppStudentConsent(student._id);
}
