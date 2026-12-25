import News from "../models/news.model.js";
import User from "../models/users.model.js";
import WhatsAppConsentEvent from "../models/whatsappConsentEvent.model.js";
import WhatsAppIncoming from "../models/whatsappIncoming.model.js";
import WhatsAppMessage from "../models/whatsappMessage.model.js";
import asyncHandler from "../utils/asyncHandler.js";
import mongoose from "mongoose";
import {
  getWhatsAppRecipientCount,
  getWhatsAppSendingStatus,
  processWhatsAppJobs,
  requeueFailedWhatsAppMessages,
  resumeWhatsAppSending,
} from "../services/whatsappCloud.service.js";
import {
  getWhatsAppStudentConsent as readWhatsAppStudentConsent,
  resubscribeWhatsAppStudentByAdmin,
} from "../services/whatsappConsent.service.js";
import { findStudentConversationPhone } from "../services/whatsappInbox.service.js";
import { accentInsensitivePattern } from "../utils/accentInsensitiveRegex.js";
import { escapeRegex } from "../utils/escapeRegex.js";
import { estimateWhatsAppSendDays } from "../utils/whatsappConfig.js";
import { whatsappConsentStatus } from "../utils/whatsappConsent.js";
import {
  WHATSAPP_MESSAGE_STATUSES,
  WHATSAPP_STATUS_FILTERS,
  cumulativeWhatsAppCounts,
} from "../utils/whatsappStatus.js";

const ESTIMATED_COST_PER_MESSAGE_USD = 0.0225;
const DASHBOARD_LIMIT = 100;
const CAMPAIGN_PAGE_SIZE = 50;
const CAMPAIGN_PAGE_SIZE_MAX = 100;
const SEARCH_MAX_LENGTH = 100;

function badRequest(message) {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
}

function requireObjectId(value, message) {
  if (typeof value !== "string" || !/^[a-f\d]{24}$/i.test(value)) throw badRequest(message);
  return new mongoose.Types.ObjectId(value);
}

function positiveInteger(value, fallback, max = Number.MAX_SAFE_INTEGER) {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, max);
}

function emptyStatusCounts() {
  return Object.fromEntries(WHATSAPP_MESSAGE_STATUSES.map((status) => [status, 0]));
}

export const getWhatsAppCampaignPreview = asyncHandler(async (req, res) => {
  const [recipients, sending] = await Promise.all([
    getWhatsAppRecipientCount(),
    getWhatsAppSendingStatus(),
  ]);
  res.json({
    recipients,
    estimatedCostUsd: Number((recipients * ESTIMATED_COST_PER_MESSAGE_USD).toFixed(4)),
    estimatedUnitCostUsd: ESTIMATED_COST_PER_MESSAGE_USD,
    dailyLimit: sending.dailyLimit,
    usedInWindow: sending.used,
    estimatedDays: estimateWhatsAppSendDays({
      recipients,
      dailyLimit: sending.dailyLimit,
      usedInWindow: sending.used,
    }),
    sendingEnabled: sending.enabled,
    paused: Boolean(sending.paused),
  });
});

// POST /api/whatsapp/resume — reprend un envoi suspendu (token, permission…).
export const resumeWhatsAppCampaigns = asyncHandler(async (req, res) => {
  const resumed = await resumeWhatsAppSending({ reason: "admin" });
  if (resumed) void processWhatsAppJobs();
  res.json({ resumed, sending: await getWhatsAppSendingStatus() });
});

// POST /api/whatsapp/campaigns/:newsId/retry-failed — remet en file les
// messages en échec avant acceptation par Meta (ex. pause corrigée tard) ;
// `uncertain` : échecs laissés de côté car le message a peut-être été reçu ;
// `failed` : tous les échecs qui restent.
export const retryFailedWhatsAppCampaign = asyncHandler(async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.newsId)) {
    throw badRequest("Identifiant d'actualité invalide.");
  }
  const { requeued, uncertain, failed } = await requeueFailedWhatsAppMessages(req.params.newsId);
  if (requeued) void processWhatsAppJobs();
  res.json({ requeued, uncertain, failed });
});

/**
 * Étudiants passés par une désinscription : désinscrits, en attente de
 * confirmation, ou réabonnés depuis (pour garder la trace côté admin).
 * Le dernier événement de l'historique donne la source et la date.
 */
async function listConsentChanges() {
  const [lastEvents, flagged] = await Promise.all([
    WhatsAppConsentEvent.aggregate([
      { $sort: { createdAt: 1, _id: 1 } },
      {
        $group: {
          _id: "$student",
          lastAt: { $last: "$createdAt" },
          action: { $last: "$action" },
          source: { $last: "$source" },
          adminName: { $last: "$adminName" },
          // Réabonné par un admin : désinscrit avant, même si l'historique n'existait pas encore.
          stopped: { $max: { $in: ["$action", ["opt_out_requested", "opt_out", "resubscribed"]] } },
        },
      },
      { $match: { stopped: true } },
      { $sort: { lastAt: -1 } },
      { $limit: DASHBOARD_LIMIT },
    ]),
    User.find({
      role: "étudiant",
      $or: [{ whatsappOptOutAt: { $ne: null } }, { whatsappOptOutPendingAt: { $ne: null } }],
    })
      .select("_id whatsappOptOutAt whatsappOptOutPendingAt")
      .sort({ whatsappOptOutPendingAt: -1, whatsappOptOutAt: -1 })
      .limit(DASHBOARD_LIMIT)
      .lean(),
  ]);

  const eventByStudent = new Map(lastEvents.map((event) => [String(event._id), event]));
  const ids = [...new Set([...lastEvents.map((event) => String(event._id)), ...flagged.map((user) => String(user._id))])];
  const students = await User.find({ _id: { $in: ids }, role: "étudiant" })
    .select("_id name phone whatsappOptIn whatsappOptOutAt whatsappOptOutPendingAt whatsappOptOutPendingSource")
    .lean();

  return students
    .map((student) => {
      const event = eventByStudent.get(String(student._id));
      const changedAt = [event?.lastAt, student.whatsappOptOutPendingAt, student.whatsappOptOutAt]
        .filter(Boolean)
        .map((date) => new Date(date))
        .sort((a, b) => b - a)[0] || null;
      return {
        _id: student._id,
        name: student.name,
        phone: student.phone || "",
        status: whatsappConsentStatus(student),
        whatsappOptOutAt: student.whatsappOptOutAt || null,
        pendingSince: student.whatsappOptOutPendingAt || null,
        changedAt,
        lastEvent: event
          ? { action: event.action, source: event.source, adminName: event.adminName || "", createdAt: event.lastAt }
          : null,
      };
    })
    .sort((a, b) => (b.changedAt?.getTime() || 0) - (a.changedAt?.getTime() || 0))
    .slice(0, DASHBOARD_LIMIT);
}

export const getWhatsAppDashboard = asyncHandler(async (req, res) => {
  const [articles, counts, incoming, optedOut, sending] = await Promise.all([
    News.find({ whatsappCampaignRequested: true })
      .select("_id title status publishedAt whatsappCampaignQueuedAt")
      .sort({ publishedAt: -1 })
      .limit(DASHBOARD_LIMIT)
      .lean(),
    WhatsAppMessage.aggregate([
      { $group: { _id: { news: "$news", status: "$status" }, count: { $sum: 1 } } },
    ]),
    WhatsAppIncoming.find()
      .select("-replySentAt -replyWamid")
      .sort({ receivedAt: -1 })
      .limit(DASHBOARD_LIMIT)
      .populate("student", "name email")
      .lean(),
    listConsentChanges(),
    getWhatsAppSendingStatus(),
  ]);

  const byNews = new Map(articles.map((article) => [
    String(article._id),
    { ...article, counts: emptyStatusCounts() },
  ]));
  for (const entry of counts) {
    const campaign = byNews.get(String(entry._id.news));
    if (campaign && Object.hasOwn(campaign.counts, entry._id.status)) {
      campaign.counts[entry._id.status] = entry.count;
    }
  }

  res.json({
    // counts : nombre de messages par statut actuel ; totals : compteurs
    // cumulés affichés (un message lu compte aussi comme envoyé et délivré).
    campaigns: [...byNews.values()].map((campaign) => ({
      ...campaign,
      totals: cumulativeWhatsAppCounts(campaign.counts),
    })),
    incoming,
    optedOut,
    sending,
  });
});

// GET /api/whatsapp/campaigns/:newsId/messages?status=&q=&page=&limit=
// Tous les étudiants ciblés par une actualité, filtrables par statut cumulé
// (mêmes règles que les compteurs) et par nom ou numéro.
export const getWhatsAppCampaignMessages = asyncHandler(async (req, res) => {
  const newsId = requireObjectId(req.params.newsId, "Identifiant d'actualité invalide.");
  const status = String(req.query.status || "all");
  if (status !== "all" && !Object.hasOwn(WHATSAPP_STATUS_FILTERS, status)) {
    throw badRequest("Filtre de statut invalide.");
  }
  const search = String(req.query.q || "").trim().slice(0, SEARCH_MAX_LENGTH);
  const limit = positiveInteger(req.query.limit, CAMPAIGN_PAGE_SIZE, CAMPAIGN_PAGE_SIZE_MAX);
  const page = positiveInteger(req.query.page, 1, 100_000);

  const news = await News.findOne({ _id: newsId, whatsappCampaignRequested: true })
    .select("_id title status publishedAt whatsappCampaignQueuedAt")
    .lean();
  if (!news) {
    const error = new Error("Campagne WhatsApp introuvable.");
    error.statusCode = 404;
    throw error;
  }

  const match = { news: news._id };
  if (status !== "all") match.status = { $in: WHATSAPP_STATUS_FILTERS[status] };

  const pipeline = [
    { $match: match },
    { $lookup: { from: User.collection.name, localField: "student", foreignField: "_id", as: "studentDoc" } },
    { $unwind: { path: "$studentDoc", preserveNullAndEmptyArrays: true } },
  ];
  if (search) {
    const conditions = [{ "studentDoc.name": { $regex: accentInsensitivePattern(search), $options: "i" } }];
    // Numéro : chiffres seuls, sans 00 initial (« +216 22 », « 22 123 456 »…).
    const digits = search.replace(/\D/g, "").replace(/^00/, "");
    if (digits.length >= 2) conditions.push({ recipientPhone: { $regex: escapeRegex(digits) } });
    pipeline.push({ $match: { $or: conditions } });
  }
  pipeline.push({
    $facet: {
      total: [{ $count: "count" }],
      rows: [
        { $sort: { "studentDoc.name": 1, _id: 1 } },
        { $skip: (page - 1) * limit },
        { $limit: limit },
        {
          $project: {
            _id: 1,
            student: 1,
            recipientPhone: 1,
            status: 1,
            statusUpdatedAt: 1,
            sentAt: 1,
            createdAt: 1,
            errorCode: 1,
            errorMessage: 1,
            "studentDoc._id": 1,
            "studentDoc.name": 1,
            "studentDoc.whatsappOptIn": 1,
            "studentDoc.whatsappOptOutPendingAt": 1,
          },
        },
      ],
    },
  });

  const [[result], rawCounts] = await Promise.all([
    WhatsAppMessage.aggregate(pipeline).collation({ locale: "fr", strength: 2 }),
    WhatsAppMessage.aggregate([
      { $match: { news: news._id } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
  ]);
  const counts = emptyStatusCounts();
  for (const entry of rawCounts) {
    if (Object.hasOwn(counts, entry._id)) counts[entry._id] = entry.count;
  }

  res.json({
    news,
    totals: cumulativeWhatsAppCounts(counts),
    status,
    q: search,
    page,
    limit,
    total: result?.total?.[0]?.count || 0,
    rows: (result?.rows || []).map((row) => ({
      _id: row._id,
      student: row.studentDoc?._id || row.student,
      name: row.studentDoc?.name || "",
      phone: row.recipientPhone,
      status: row.status,
      // Jamais envoyé : date de mise en file (updatedAt bouge à chaque report).
      statusAt: row.statusUpdatedAt || row.sentAt || row.createdAt || null,
      // Un code d'erreur n'explique qu'un échec (un ignoré garde parfois celui d'un essai antérieur).
      errorCode: row.status === "failed" ? row.errorCode || "" : "",
      errorMessage: row.status === "failed" ? row.errorMessage || "" : "",
      consentStatus: row.studentDoc ? whatsappConsentStatus(row.studentDoc) : null,
    })),
  });
});

// Fiche de consentement + numéro de la conversation à ouvrir (null s'il n'y en a pas).
async function withConversationPhone(consent) {
  return { ...consent, conversationPhone: await findStudentConversationPhone(consent.student) };
}

// GET /api/whatsapp/students/:id/consent — statut + historique du consentement.
export const getWhatsAppStudentConsent = asyncHandler(async (req, res) => {
  const studentId = requireObjectId(req.params.id, "Identifiant d'étudiant invalide.");
  res.json(await withConversationPhone(await readWhatsAppStudentConsent(studentId)));
});

// POST /api/whatsapp/students/:id/resubscribe — réabonnement par un admin,
// uniquement à la demande de l'étudiant (case confirmée dans l'interface).
export const resubscribeWhatsAppStudent = asyncHandler(async (req, res) => {
  const studentId = requireObjectId(req.params.id, "Identifiant d'étudiant invalide.");
  if (req.body?.confirmStudentRequest !== true) {
    throw badRequest("Confirmez que l'étudiant a demandé à être réabonné.");
  }
  res.json(await withConversationPhone(await resubscribeWhatsAppStudentByAdmin(studentId, req.user)));
});
