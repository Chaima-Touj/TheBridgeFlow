import News from "../models/news.model.js";
import NewsEmailDelivery from "../models/newsEmailDelivery.model.js";
import NewsletterSubscriber from "../models/newsletterSubscriber.model.js";
import Notification from "../models/notification.model.js";
import User from "../models/users.model.js";
import emailService from "./email.service.js";
import { notificationI18n } from "./notification.service.js";
import { decryptUnsubscribeToken } from "../utils/newsletterToken.js";
import {
  createStudentUnsubscribeToken,
  listUnsubscribeHeaders,
  unsubscribePageUrl,
} from "../utils/emailUnsubscribe.js";

/* ── Publication d'une actualité : notifications + e-mails ──────────────────
   La requête de publication ne fait que poser news.emailCampaignRequestedAt ;
   ce worker s'occupe du reste, en arrière-plan :
   1. notifications du tableau de bord (une insertion groupée) ;
   2. mise en file d'un e-mail par adresse (étudiants puis abonnés, index
      unique (news, email) : jamais deux fois la même adresse) ;
   3. envoi avec nouvel essai / backoff, lien et en-tête de désinscription. */

const MAX_ATTEMPTS = 8;
const QUEUE_BATCH_SIZE = 500;
const SEND_BATCH_SIZE = 25;
const WORK_INTERVAL_MS = 15_000;
const LEASE_MS = 5 * 60_000;
const ANNOUNCEMENT_LEASE_MS = 10 * 60_000;
const DAILY_WINDOW_MS = 24 * 60 * 60_000;
const CAP_RECHECK_MS = 5 * 60_000;
const RETRY_BASE_MS = 60_000;
const RETRY_MAX_MS = 60 * 60_000;
const UNPUBLISHED_RECHECK_MS = 30 * 60_000;
const LEASE_SWEEP_INTERVAL_MS = 5 * 60_000;
const POST_SEND_WRITE_TRIES = 3;
// Reports sans consommer d'essai pendant une panne SMTP globale : au-delà
// (≈ 3 jours au rythme d'un essai par heure), les essais comptent de nouveau,
// pour qu'une erreur mal classée ne bloque jamais une livraison indéfiniment.
const MAX_SMTP_DEFERRALS = 72;

let workerTimer;
let workerRunning = false;
let capRecheckAt = 0;
let capNoticeLogged = false;
// Panne SMTP globale (authentification, connexion, expéditeur refusé…) :
// toute la file attend, avec un délai croissant, au lieu d'épuiser les essais
// de chaque destinataire.
let smtpBackoffUntil = 0;
let smtpBackoffLevel = 0;
let lastLeaseSweepAt = 0;
// Livraisons acceptées par le serveur SMTP dont l'enregistrement a échoué
// (base indisponible) : rejouées avant tout nouvel envoi.
const acceptedDeliveries = new Map();
// Refus, reports et livraisons ignorées dont l'enregistrement a échoué : rejoués
// de la même façon, pour qu'un refus certain ne devienne pas « interrompu ».
const settledDeliveries = new Map();
// Refus identiques et consécutifs à l'étape RCPT TO (sans succès entre eux) :
// au-delà de RCPT_STREAK_LIMIT, c'est le serveur qui refuse tout (politique
// d'expéditeur, quota…) et non ces adresses : la file attend.
const RCPT_STREAK_LIMIT = 10;
let rcptStreak = { key: "", ids: [] };

const INTERRUPTED_ERROR = "Envoi interrompu pendant la transmission SMTP : l'e-mail a peut-être été reçu, il n'est pas renvoyé.";

const activeStudentFilter = { role: "étudiant", isVerified: true, isActive: true };

function logFailure(stage, error, details = {}) {
  console.error("[news-email] Workflow failed", {
    stage,
    message: error?.message || String(error),
    ...details,
  });
}

function clientBaseUrl() {
  return (process.env.CLIENT_URL || "http://localhost:5173").replace(/\/+$/, "");
}

/** Plafond optionnel (ex. offre gratuite Brevo : 300 e-mails / jour, tous envois confondus). */
export function newsEmailDailyLimit(env = process.env) {
  const limit = Number(env.NEWS_EMAIL_DAILY_LIMIT);
  return Number.isInteger(limit) && limit > 0 ? limit : 0;
}

export function newsEmailRetryDelayMs(attempt) {
  const exponent = Math.max(0, Math.min(Number(attempt) - 1 || 0, 20));
  return Math.min(RETRY_MAX_MS, RETRY_BASE_MS * (2 ** exponent));
}

/**
 * Nature d'un échec d'envoi (codes Nodemailer : chaînes « EAUTH »…) :
 * - "permanent" : adresse refusée définitivement (RCPT TO + 5xx), adresse ou
 *   message rejetés avant tout envoi (vérifications locales « API », taille) ;
 * - "retry"     : propre à cet e-mail (refus temporaire de l'adresse, erreur
 *   sans code SMTP : base de données…) → nouvel essai avec backoff ;
 * - "global"    : authentification, connexion, expéditeur, DATA, quota… :
 *   touche tous les envois.
 */
export function classifyNewsEmailFailure(failure) {
  const code = typeof failure?.code === "string" ? failure.code : "";
  const command = failure?.command;
  const responseCode = Number(failure?.responseCode);
  if (command === "RCPT TO") {
    // 421 : le serveur ferme la connexion (RFC 5321). Expéditeur, relais ou
    // authentification refusés à cette étape : rien à voir avec l'adresse.
    const reply = `${failure?.response || ""} ${failure?.error || ""}`;
    if (responseCode === 421 || /\b(?:sender|relay(?:ing)?|authenticat\w*)\b/i.test(reply)) return "global";
    return responseCode >= 500 && responseCode < 600 ? "permanent" : "retry";
  }
  if (!code) return "retry";
  if (command === "API" && code === "EENVELOPE" && !/sender/i.test(String(failure?.error || ""))) return "permanent";
  if (code === "EMESSAGE" && (command === "API" || command === "MAIL FROM")) return "permanent";
  return "global";
}

/**
 * Erreur de transport qui peut survenir après l'envoi du contenu (délai
 * d'inactivité en attendant la réponse finale, socket coupé, connexion fermée) :
 * l'e-mail a peut-être été reçu. La file attend quand même, mais l'essai est
 * consommé (au plus MAX_ATTEMPTS envois). Les erreurs de connexion initiale,
 * de TLS ou d'authentification arrivent, elles, avant tout envoi.
 */
export function isPossiblyTransmittedEmailFailure(failure) {
  const code = typeof failure?.code === "string" ? failure.code : "";
  const text = String(failure?.error || failure?.message || "");
  if (code === "ETIMEDOUT") return !/connection timeout|greeting never received|dns/i.test(text);
  if (code === "ECONNECTION") return /closed unexpectedly/i.test(text);
  if (code === "ESOCKET") {
    return !/certificate|self.signed|ssl|tls|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH/i.test(text);
  }
  return false;
}

/**
 * Mise à jour après un échec d'envoi.
 * - permanent : échec immédiat ;
 * - global    : la file entière attend (globalFailure) et cette livraison est
 *   reportée SANS consommer son essai (au plus MAX_SMTP_DEFERRALS fois), avec
 *   son propre délai croissant pour ne pas monopoliser les essais suivants ;
 * - retry     : nouvel essai avec backoff, échec après MAX_ATTEMPTS.
 * kind : classement imposé (ex. « global » quand le disjoncteur RCPT déclenche).
 */
export function newsEmailFailureUpdate(failure, attempts, now = new Date(), { smtpDeferrals = 0, globalWaitMs = 0, kind: forcedKind } = {}) {
  const kind = forcedKind || classifyNewsEmailFailure(failure);
  const lastError = String(failure?.error || failure?.message || "Email not sent").slice(0, 500);
  if (kind === "global" && smtpDeferrals < MAX_SMTP_DEFERRALS && !isPossiblyTransmittedEmailFailure(failure)) {
    const waitMs = Math.max(globalWaitMs, newsEmailRetryDelayMs(smtpDeferrals + 1));
    return {
      outcome: "deferred",
      globalFailure: true,
      update: {
        $set: { status: "pending", nextAttemptAt: new Date(now.getTime() + waitMs), lastError },
        $inc: { attempts: -1, smtpDeferrals: 1 },
        $unset: { claimedAt: 1, sendStartedAt: 1 },
      },
    };
  }
  const failed = kind === "permanent" || attempts >= MAX_ATTEMPTS;
  const retryDelayMs = newsEmailRetryDelayMs(attempts);
  return {
    outcome: failed ? "failed" : "retry",
    globalFailure: kind === "global",
    update: {
      $set: {
        status: failed ? "failed" : "pending",
        nextAttemptAt: new Date(now.getTime() + (kind === "global" ? Math.max(globalWaitMs, retryDelayMs) : retryDelayMs)),
        lastError,
      },
      $unset: { claimedAt: 1, sendStartedAt: 1 },
    },
  };
}

/** Vrai si l'erreur ne vient que de doublons (index unique) : déjà fait. */
export function isOnlyDuplicateKeyError(error) {
  const writeErrors = Array.isArray(error?.writeErrors) ? error.writeErrors : [];
  if (!writeErrors.length) return error?.code === 11000;
  return writeErrors.every((entry) => (entry?.code ?? entry?.err?.code) === 11000);
}

function deliveryUpsert(newsId, fields) {
  return {
    updateOne: {
      filter: { news: newsId, email: fields.email },
      update: {
        $setOnInsert: {
          news: newsId,
          status: "pending",
          attempts: 0,
          nextAttemptAt: new Date(),
          ...fields,
        },
      },
      upsert: true,
    },
  };
}

export function buildStudentDeliveryOps(newsId, students) {
  return students.flatMap((student) => {
    const email = typeof student.email === "string" ? student.email.trim().toLowerCase() : "";
    if (!email) return [];
    return [deliveryUpsert(newsId, { email, recipientType: "student", user: student._id, language: "fr" })];
  });
}

export function buildSubscriberDeliveryOps(newsId, subscribers) {
  return subscribers.flatMap((subscriber) => {
    const email = typeof subscriber.email === "string" ? subscriber.email.trim().toLowerCase() : "";
    if (!email) return [];
    return [deliveryUpsert(newsId, {
      email,
      recipientType: "subscriber",
      subscriber: subscriber._id,
      language: ["fr", "en", "ar"].includes(subscriber.language) ? subscriber.language : "fr",
    })];
  });
}

/* ── 1. Notifications du tableau de bord ─────────────────────────────────── */

async function announceInApp(newsId) {
  const now = new Date();
  const claim = await News.findOneAndUpdate(
    {
      _id: newsId,
      status: "published",
      emailCampaignRequestedAt: { $ne: null },
      publishedAnnouncementSentAt: null,
      $or: [
        { publishedAnnouncementClaimedAt: null },
        { publishedAnnouncementClaimedAt: { $lt: new Date(now.getTime() - ANNOUNCEMENT_LEASE_MS) } },
      ],
    },
    { $set: { publishedAnnouncementClaimedAt: now } },
    { new: true },
  ).select("_id title publishedAnnouncementLastUserId").lean();
  if (!claim) return;

  try {
    const link = `/blog/${claim._id}`;
    const base = {
      title: "Nouvelle actualité disponible",
      message: `Une nouvelle actualité vient d'être publiée : "${claim.title}".`,
      type: "info",
      link,
      i18n: notificationI18n("newsPublished", { articleTitle: claim.title }),
    };
    // Parcours par _id croissant ; après chaque lot, le dernier étudiant
    // notifié est enregistré : une annonce interrompue reprend après lui.
    // dedupeKey (index unique) : un lot réinséré après une interruption
    // entre l'insertion et l'avancée du curseur ne crée aucun doublon.
    const insertBatch = async (docs) => {
      try {
        await Notification.insertMany(docs, { ordered: false });
      } catch (error) {
        if (!isOnlyDuplicateKeyError(error)) throw error;
      }
      await News.updateOne(
        { _id: claim._id, publishedAnnouncementClaimedAt: now },
        { $set: { publishedAnnouncementLastUserId: docs[docs.length - 1].userId } },
      );
    };
    const resumeAfter = claim.publishedAnnouncementLastUserId;
    let batch = [];
    const students = User.find({ ...activeStudentFilter, ...(resumeAfter ? { _id: { $gt: resumeAfter } } : {}) })
      .select("_id")
      .sort({ _id: 1 })
      .lean()
      .cursor();
    for await (const student of students) {
      batch.push({ userId: student._id, ...base, dedupeKey: `news-published:${claim._id}:${student._id}` });
      if (batch.length === QUEUE_BATCH_SIZE) {
        await insertBatch(batch);
        batch = [];
      }
    }
    if (batch.length) await insertBatch(batch);
    await News.updateOne(
      { _id: claim._id, publishedAnnouncementClaimedAt: now },
      {
        $set: { publishedAnnouncementSentAt: new Date() },
        $unset: { publishedAnnouncementClaimedAt: 1, publishedAnnouncementLastUserId: 1 },
      },
    );
  } catch (error) {
    await News.updateOne(
      { _id: claim._id, publishedAnnouncementClaimedAt: now },
      { $unset: { publishedAnnouncementClaimedAt: 1 } },
    ).catch(() => {});
    logFailure("announce", error, { newsId: String(claim._id) });
  }
}

async function announcePendingNews() {
  const pending = await News.find({
    status: "published",
    emailCampaignRequestedAt: { $ne: null },
    publishedAnnouncementSentAt: null,
  }).select("_id").limit(20).lean();
  for (const article of pending) await announceInApp(article._id);
}

/* ── 2. Mise en file (un e-mail par adresse) ─────────────────────────────── */

async function flush(operations) {
  if (operations.length) await NewsEmailDelivery.bulkWrite(operations, { ordered: false });
}

async function queueCampaign(newsId) {
  const now = new Date();
  const claim = await News.findOneAndUpdate(
    {
      _id: newsId,
      status: "published",
      emailCampaignRequestedAt: { $ne: null },
      emailCampaignQueuedAt: null,
      $or: [
        { emailCampaignClaimedAt: null },
        { emailCampaignClaimedAt: { $lt: new Date(now.getTime() - LEASE_MS) } },
      ],
    },
    { $set: { emailCampaignClaimedAt: now } },
    { new: true },
  ).select("_id emailCampaignRequestedAt").lean();
  if (!claim) return;

  try {
    // Étudiants d'abord : une adresse aussi abonnée à la newsletter garde la
    // version étudiant ($setOnInsert n'écrase pas une ligne existante).
    let operations = [];
    const students = User.find({ ...activeStudentFilter, newsEmailOptOut: { $ne: true } })
      .select("_id email")
      .lean()
      .cursor();
    for await (const student of students) {
      operations.push(...buildStudentDeliveryOps(claim._id, [student]));
      if (operations.length >= QUEUE_BATCH_SIZE) {
        await flush(operations);
        operations = [];
      }
    }
    await flush(operations);

    operations = [];
    const subscribers = NewsletterSubscriber.find({
      subscribed: true,
      subscribedAt: { $lte: claim.emailCampaignRequestedAt },
    }).select("_id email language").lean().cursor();
    for await (const subscriber of subscribers) {
      operations.push(...buildSubscriberDeliveryOps(claim._id, [subscriber]));
      if (operations.length >= QUEUE_BATCH_SIZE) {
        await flush(operations);
        operations = [];
      }
    }
    await flush(operations);

    await News.updateOne(
      { _id: claim._id, emailCampaignClaimedAt: now },
      { $set: { emailCampaignQueuedAt: new Date() }, $unset: { emailCampaignClaimedAt: 1 } },
    );
  } catch (error) {
    await News.updateOne(
      { _id: claim._id, emailCampaignClaimedAt: now },
      { $unset: { emailCampaignClaimedAt: 1 } },
    ).catch(() => {});
    logFailure("queue", error, { newsId: String(claim._id) });
  }
}

async function queuePendingCampaigns() {
  const pending = await News.find({
    status: "published",
    emailCampaignRequestedAt: { $ne: null },
    emailCampaignQueuedAt: null,
  }).select("_id").limit(20).lean();
  for (const article of pending) await queueCampaign(article._id);
}

/* ── 3. Envoi ────────────────────────────────────────────────────────────── */

function skipped(reason) {
  return { success: false, skipped: true, reason };
}

// markStarted() : posé juste avant la transmission SMTP (faux si la
// réclamation a été perdue, auquel cas rien n'est envoyé).
async function sendDelivery(delivery, markStarted = async () => true) {
  const news = await News.findById(delivery.news).select("_id title excerpt status").lean();
  if (!news) return skipped("news_deleted");
  // Repassée en brouillon (correction…) : on attend sa republication.
  if (news.status && news.status !== "published") return { postpone: true };
  const url = `${clientBaseUrl()}/blog/${news._id}`;

  if (delivery.recipientType === "student") {
    const user = await User.findOne({ _id: delivery.user, ...activeStudentFilter })
      .select("_id name email newsEmailOptOut")
      .lean();
    if (!user) return skipped("account_inactive");
    if (user.newsEmailOptOut === true) return skipped("opted_out");
    if (String(user.email || "").toLowerCase() !== delivery.email) return skipped("email_changed");
    const token = createStudentUnsubscribeToken(user._id);
    if (!(await markStarted())) return { lostClaim: true };
    return emailService.sendNewsPublished(delivery.email, {
      recipientName: user.name,
      title: news.title,
      excerpt: news.excerpt,
      url,
      unsubscribeUrl: unsubscribePageUrl(token),
    }, { headers: listUnsubscribeHeaders(token) });
  }

  const subscriber = await NewsletterSubscriber.findOne({ _id: delivery.subscriber, subscribed: true })
    .select("_id +encryptedUnsubscribeToken +unsubscribeTokenIv +unsubscribeTokenAuthTag")
    .lean();
  if (!subscriber) return skipped("unsubscribed");
  // Un compte étudiant actif décide pour son adresse (préférence du compte).
  if (await User.exists({ email: delivery.email, ...activeStudentFilter })) return skipped("student_account");
  if (!subscriber.encryptedUnsubscribeToken) return skipped("unsubscribe_link_unavailable");
  const token = decryptUnsubscribeToken({
    encryptedToken: subscriber.encryptedUnsubscribeToken,
    tokenIv: subscriber.unsubscribeTokenIv,
    tokenAuthTag: subscriber.unsubscribeTokenAuthTag,
  });
  if (!(await markStarted())) return { lostClaim: true };
  return emailService.sendNewsletterPublication(delivery.email, {
    language: delivery.language,
    title: news.title,
    excerpt: news.excerpt,
    url,
    unsubscribeUrl: unsubscribePageUrl(token),
  }, { headers: listUnsubscribeHeaders(token) });
}

async function claimNextDelivery() {
  const now = new Date();
  return NewsEmailDelivery.findOneAndUpdate(
    {
      attempts: { $lt: MAX_ATTEMPTS },
      $or: [
        { status: "pending", nextAttemptAt: { $lte: now } },
        // Bail expiré AVANT la transmission SMTP (sans marqueur) : renvoi sans risque.
        { status: "sending", claimedAt: { $lt: new Date(now.getTime() - LEASE_MS) }, sendStartedAt: null },
      ],
    },
    { $set: { status: "sending", claimedAt: now }, $unset: { sendStartedAt: 1 }, $inc: { attempts: 1 } },
    { new: true, sort: { nextAttemptAt: 1 } },
  ).lean();
}

async function writeWithRetry(write) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await write();
    } catch (error) {
      if (attempt >= POST_SEND_WRITE_TRIES) throw error;
      await new Promise((resolve) => setTimeout(resolve, 250 * attempt));
    }
  }
}

// Rejoue les livraisons acceptées par le serveur SMTP pas encore enregistrées
// (sans effet si l'écriture avait en fait abouti).
async function flushAcceptedDeliveries() {
  for (const [key, entry] of acceptedDeliveries) {
    await writeWithRetry(() => NewsEmailDelivery.updateOne(
      { _id: entry.deliveryId, status: { $ne: "sent" } },
      { $set: { status: "sent", sentAt: entry.sentAt, lastError: "" }, $unset: { claimedAt: 1 } },
    ));
    acceptedDeliveries.delete(key);
  }
}

// Rejoue les refus / reports / livraisons ignorées pas encore enregistrés. La
// livraison est encore « sending » (marqueur : jamais réclamée de nouveau) ou
// déjà marquée interrompue par le balayage : la décision certaine la remplace.
async function flushSettledDeliveries() {
  for (const [key, entry] of settledDeliveries) {
    await writeWithRetry(() => NewsEmailDelivery.updateOne(
      {
        _id: entry.deliveryId,
        $or: [
          { status: "sending", claimedAt: entry.claimedAt },
          { status: "failed", lastError: INTERRUPTED_ERROR },
        ],
      },
      entry.update,
    ));
    settledDeliveries.delete(key);
  }
}

async function recordSettledDelivery(delivery, update) {
  settledDeliveries.set(String(delivery._id), { deliveryId: delivery._id, claimedAt: delivery.claimedAt, update });
  await flushSettledDeliveries();
}

// Disjoncteur RCPT TO : vrai quand les derniers refus identiques (même étape,
// même réponse) dépassent la limite. Les livraisons déjà refusées dans la
// série sont alors remises en file, sans consommer leur essai.
async function noteRcptFailure(delivery, failure, globalWaitMs) {
  if (failure?.command !== "RCPT TO") {
    rcptStreak = { key: "", ids: [] };
    return false;
  }
  const key = `${failure.responseCode || ""}|${String(failure.response || failure.error || "").replace(/<[^>]*>/g, "").slice(0, 120)}`;
  if (key !== rcptStreak.key) rcptStreak = { key, ids: [] };
  rcptStreak.ids.push(delivery._id);
  if (rcptStreak.ids.length < RCPT_STREAK_LIMIT) return false;
  const earlier = rcptStreak.ids.slice(0, -1);
  rcptStreak = { key: "", ids: [] };
  await NewsEmailDelivery.updateMany(
    { _id: { $in: earlier }, status: { $in: ["failed", "pending"] }, smtpDeferrals: { $lt: MAX_SMTP_DEFERRALS } },
    {
      $set: { status: "pending", nextAttemptAt: new Date(Date.now() + globalWaitMs) },
      $inc: { attempts: -1, smtpDeferrals: 1 },
    },
  );
  console.warn(`[news-email] ${RCPT_STREAK_LIMIT} refus identiques à l'étape RCPT TO (${failure.responseCode || "?"}) : le serveur SMTP refuse probablement tous les envois (expéditeur, quota…). File en attente, livraisons remises en file.`);
  return true;
}

async function processDelivery(delivery) {
  const claimed = { _id: delivery._id, status: "sending", claimedAt: delivery.claimedAt };
  const markStarted = async () => {
    const marked = await NewsEmailDelivery.updateOne(claimed, { $set: { sendStartedAt: new Date() } });
    return marked?.matchedCount !== 0;
  };
  let result;
  try {
    result = await sendDelivery(delivery, markStarted);
  } catch (error) {
    result = { success: false, error: error.message, code: error.code };
  }

  if (result?.lostClaim) return "lost-claim";
  if (result?.success) {
    rcptStreak = { key: "", ids: [] };
    // Jamais de second envoi : réessayée sur place, puis gardée en mémoire.
    acceptedDeliveries.set(String(delivery._id), { deliveryId: delivery._id, sentAt: new Date() });
    await flushAcceptedDeliveries();
    return "sent";
  }
  if (result?.skipped) {
    await recordSettledDelivery(delivery, {
      $set: { status: "skipped", skipReason: String(result.reason || "skipped").slice(0, 80) },
      $unset: { claimedAt: 1, sendStartedAt: 1 },
    });
    return "skipped";
  }
  if (result?.postpone) {
    // Sans consommer l'essai pris par la réclamation.
    await recordSettledDelivery(delivery, {
      $set: { status: "pending", nextAttemptAt: new Date(Date.now() + UNPUBLISHED_RECHECK_MS) },
      $inc: { attempts: -1 },
      $unset: { claimedAt: 1, sendStartedAt: 1 },
    });
    return "postponed";
  }
  const nextGlobalWaitMs = () => {
    smtpBackoffLevel = Math.min(smtpBackoffLevel + 1, 20);
    const waitMs = newsEmailRetryDelayMs(smtpBackoffLevel);
    smtpBackoffUntil = Date.now() + waitMs;
    return waitMs;
  };
  let kind = classifyNewsEmailFailure(result);
  let globalWaitMs = kind === "global" ? nextGlobalWaitMs() : 0;
  if (kind !== "global" && (await noteRcptFailure(delivery, result, newsEmailRetryDelayMs(smtpBackoffLevel + 1)))) {
    kind = "global";
    globalWaitMs = nextGlobalWaitMs();
  }
  const { outcome, update, globalFailure } = newsEmailFailureUpdate(result, delivery.attempts, new Date(), {
    smtpDeferrals: delivery.smtpDeferrals || 0,
    globalWaitMs,
    kind,
  });
  await recordSettledDelivery(delivery, update);
  logFailure("send", { message: result?.error }, {
    deliveryId: String(delivery._id),
    newsId: String(delivery.news),
    attempt: delivery.attempts,
    code: result?.code || "",
    responseCode: result?.responseCode || "",
    command: result?.command || "",
    decision: outcome,
  });
  if (globalFailure) {
    console.warn(`[news-email] Erreur SMTP globale (${result?.code || "inconnue"}) : file en attente ${Math.round(globalWaitMs / 1000)} s, sans consommer les essais des destinataires. Vérifiez SMTP_* / l'expéditeur (EMAIL_FROM validé dans Brevo).`);
    return "smtp-down";
  }
  return outcome;
}

// Livraisons restées « sending » après un arrêt du processus (bail expiré) :
// interrompues pendant la transmission SMTP → peut-être reçues, jamais
// renvoyées ; interrompues avant, au dernier essai → échec (les autres sont
// simplement reprises par la file).
async function expireAbandonedClaims(now) {
  if (now.getTime() - lastLeaseSweepAt < LEASE_SWEEP_INTERVAL_MS) return;
  lastLeaseSweepAt = now.getTime();
  const expired = { status: "sending", claimedAt: { $lt: new Date(now.getTime() - LEASE_MS) } };
  await NewsEmailDelivery.updateMany(
    { ...expired, sendStartedAt: { $ne: null } },
    {
      $set: { status: "failed", lastError: INTERRUPTED_ERROR },
      $unset: { claimedAt: 1 },
    },
  );
  await NewsEmailDelivery.updateMany(
    { ...expired, sendStartedAt: null, attempts: { $gte: MAX_ATTEMPTS } },
    {
      $set: { status: "failed", lastError: "Dernier essai interrompu avant la transmission (redémarrage)." },
      $unset: { claimedAt: 1 },
    },
  );
}

async function sendBudget() {
  const limit = newsEmailDailyLimit();
  if (!limit) return SEND_BATCH_SIZE;
  const sent = await NewsEmailDelivery.countDocuments({ sentAt: { $gte: new Date(Date.now() - DAILY_WINDOW_MS) } });
  return Math.max(0, Math.min(SEND_BATCH_SIZE, limit - sent));
}

async function processDeliveries() {
  await expireAbandonedClaims(new Date());
  if (Date.now() < smtpBackoffUntil) return;
  if (Date.now() < capRecheckAt) return;
  const budget = await sendBudget();
  if (budget <= 0) {
    capRecheckAt = Date.now() + CAP_RECHECK_MS;
    if (!capNoticeLogged) {
      capNoticeLogged = true;
      console.warn(`[news-email] Plafond NEWS_EMAIL_DAILY_LIMIT (${newsEmailDailyLimit()} / 24 h) atteint : les e-mails restants partiront dès qu'une place se libère.`);
    }
    return;
  }
  capRecheckAt = 0;
  capNoticeLogged = false;
  for (let index = 0; index < budget; index += 1) {
    const delivery = await claimNextDelivery();
    if (!delivery) return;
    const outcome = await processDelivery(delivery);
    if (outcome === "sent") smtpBackoffLevel = 0;
    if (outcome === "smtp-down") return;
  }
}

export async function processNewsEmailJobs() {
  if (workerRunning) return;
  workerRunning = true;
  try {
    // D'abord les envois acceptés ou refusés mais pas encore enregistrés.
    await flushAcceptedDeliveries();
    await flushSettledDeliveries();
    await announcePendingNews();
    await queuePendingCampaigns();
    await processDeliveries();
  } catch (error) {
    logFailure("worker", error);
  } finally {
    workerRunning = false;
  }
}

export function startNewsEmailWorker() {
  if (workerTimer) return;
  void processNewsEmailJobs();
  workerTimer = setInterval(() => void processNewsEmailJobs(), WORK_INTERVAL_MS);
  workerTimer.unref?.();
}
