import mongoose from "mongoose";
import News from "../models/news.model.js";
import asyncHandler from "../utils/asyncHandler.js";
import { normalizeDriveUrl, isBase64Image } from "../utils/driveHelper.js";
import { containsRawHtml } from "../utils/markdownContent.js";
import { processNewsEmailJobs } from "../services/newsEmail.service.js";
import {
  isWhatsAppCloudSendingEnabled,
  processWhatsAppJobs,
} from "../services/whatsappCloud.service.js";
import {
  getWhatsAppNewsRecipients,
  queueWhatsAppAnnouncementForStudents,
} from "../services/whatsappAnnouncement.service.js";
import { forgetStoredImage, resolveStoredImageInput } from "../services/storedImage.service.js";
import { publicNews } from "../utils/storedImage.js";

// image peut être un lien Google Drive (normalisé) ou une image base64
// (compression côté client, voir imageCompression.js — jamais passée à
// normalizeDriveUrl).
function normalizeNewsImage(image) {
  return isBase64Image(image) ? image : normalizeDriveUrl(image, "image");
}

function badRequest(message) {
  const error = new Error(message);
  error.statusCode = 400;
  throw error;
}

const NEWS_FIELD_LABELS = {
  title: "titre principal",
  excerpt: "introduction",
  content: "contenu principal",
  conclusion: "conclusion",
  ctaLabel: "texte de l'appel à l'action",
  ctaUrl: "lien de l'appel à l'action",
  metaTitle: "meta title",
  metaDescription: "meta description",
  category: "catégorie",
  image: "image",
};

function validateText(value, field, { required = false, maxLength = 100000 } = {}) {
  const label = NEWS_FIELD_LABELS[field] || field;
  if (value === undefined || value === null) {
    if (required) badRequest(`Le champ « ${label} » est obligatoire.`);
    return "";
  }
  if (typeof value !== "string") badRequest(`Le champ « ${label} » doit être du texte.`);
  const text = value.trim();
  if (required && !text) badRequest(`Le champ « ${label} » est obligatoire.`);
  if (text.length > maxLength) badRequest(`Le champ « ${label} » dépasse la longueur maximale autorisée.`);
  return text;
}

function validateMarkdown(value, field, options) {
  const text = validateText(value, field, options);
  if (containsRawHtml(text)) {
    badRequest(`Le champ « ${NEWS_FIELD_LABELS[field] || field} » ne peut pas contenir de HTML brut.`);
  }
  return text;
}

function validateFaq(value) {
  if (value === undefined) return undefined;
  if (value === null) return [];
  if (!Array.isArray(value) || value.length > 25) badRequest("La FAQ doit contenir au maximum 25 entrées.");
  return value.map((entry, index) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      badRequest(`L'entrée FAQ ${index + 1} est invalide.`);
    }
    return {
      question: validateText(entry.question, `La question FAQ ${index + 1}`, { required: true, maxLength: 300 }),
      answer: validateMarkdown(entry.answer, `La réponse FAQ ${index + 1}`, { required: true, maxLength: 10000 }),
    };
  });
}

function isSafeCtaUrl(value) {
  if (/^\/(?![\\/])/.test(value)) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

function validateCta(label, url) {
  if (Boolean(label) !== Boolean(url)) {
    badRequest("Le libellé et le lien de l'appel à l'action doivent être renseignés ensemble.");
  }
  if (url && !isSafeCtaUrl(url)) {
    badRequest("Le lien de l'appel à l'action doit être une URL HTTPS ou un chemin interne.");
  }
}

function validateNewsFields(body, { partial = false } = {}) {
  const fields = {
    title: { required: true, maxLength: 300 },
    excerpt: { required: true, maxLength: 5000 },
    content: { maxLength: 100000 },
    conclusion: { maxLength: 20000 },
    ctaLabel: { maxLength: 100 },
    ctaUrl: { maxLength: 2048 },
    metaTitle: { maxLength: 70 },
    metaDescription: { maxLength: 320 },
    category: { required: true, maxLength: 100 },
  };
  const payload = {};
  for (const [name, options] of Object.entries(fields)) {
    if (!partial || body[name] !== undefined) {
      payload[name] = ["content", "conclusion"].includes(name)
        ? validateMarkdown(body[name], name, options)
        : validateText(body[name], name, options);
    }
  }
  if (body.publishedAt !== undefined) {
    const publishedAt = new Date(body.publishedAt);
    if (Number.isNaN(publishedAt.getTime())) badRequest("La date de publication est invalide.");
    payload.publishedAt = publishedAt;
  }
  if (body.status !== undefined) {
    if (!["draft", "published"].includes(body.status)) badRequest("Le statut de l'article est invalide.");
    payload.status = body.status;
  }
  const faq = validateFaq(body.faq);
  if (faq !== undefined) payload.faq = faq;
  return payload;
}

function validateWhatsAppCampaignFlag(body) {
  if (body.sendWhatsApp === undefined) return false;
  if (typeof body.sendWhatsApp !== "boolean") {
    badRequest("L'option d'envoi WhatsApp doit être un booléen.");
  }
  return body.sendWhatsApp;
}

// GET /api/news?limit=3 — public, triée par date de publication décroissante.
// Image base64 remplacée par son adresse /api/images (voir utils/storedImage.js) ;
// documents Mongoose (pas lean) : les valeurs par défaut restent appliquées.
export const getAllNews = asyncHandler(async (req, res) => {
  const limit = Number(req.query.limit) || 0;
  let query = News.find({
    $or: [{ status: "published" }, { status: { $exists: false } }],
  }).sort({ publishedAt: -1 }).select("-__v");
  if (limit > 0) query = query.limit(limit);
  const news = await query;
  res.json(news.map((article) => publicNews(article.toJSON())));
});

export const getNewsById = asyncHandler(async (req, res) => {
  const article = await News.findOne({
    _id: req.params.id,
    $or: [{ status: "published" }, { status: { $exists: false } }],
  }).select("-__v");
  if (!article) return res.status(404).json({ message: "Actualité introuvable." });
  res.json(publicNews(article.toJSON()));
});

// GET /api/news/admin — réservé admin : tous statuts, image base64 comprise.
export const getAdminNews = asyncHandler(async (req, res) => {
  const news = await News.find().sort({ updatedAt: -1 }).select("-__v").lean();
  res.json(news);
});

// GET /api/news/:id/whatsapp-recipients — admin, manual WhatsApp outreach.
export const getNewsWhatsAppRecipients = asyncHandler(async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) badRequest("Identifiant d'actualité invalide.");
  const article = await News.findOne({
    _id: req.params.id,
    $or: [{ status: "published" }, { status: { $exists: false } }],
  }).select("title whatsappCampaignRequested whatsappCampaignQueuedAt").lean();
  if (!article) {
    const error = new Error("Actualité introuvable.");
    error.statusCode = 404;
    throw error;
  }
  const baseUrl = (process.env.CLIENT_URL || "http://localhost:5173").replace(/\/+$/, "");
  const recipients = await getWhatsAppNewsRecipients(article._id);
  res.json({
    announcement: { title: article.title, url: `${baseUrl}/blog/${article._id}` },
    recipients,
    sendingEnabled: isWhatsAppCloudSendingEnabled(),
    automaticCampaignPending: article.whatsappCampaignRequested && !article.whatsappCampaignQueuedAt,
  });
});

export const sendNewsWhatsAppToSelected = asyncHandler(async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) badRequest("Identifiant d'actualité invalide.");
  const studentIds = req.body?.studentIds;
  if (!Array.isArray(studentIds) || studentIds.length === 0) {
    badRequest("Sélectionnez au moins un étudiant.");
  }
  if (studentIds.some((id) => typeof id !== "string" || !mongoose.Types.ObjectId.isValid(id))) {
    badRequest("La sélection d'étudiants est invalide.");
  }
  const uniqueStudentIds = [...new Set(studentIds)];
  if (uniqueStudentIds.length > 5000) badRequest("La sélection dépasse le nombre autorisé.");

  const article = await News.findOne({
    _id: req.params.id,
    $or: [{ status: "published" }, { status: { $exists: false } }],
  }).select("_id whatsappCampaignRequested whatsappCampaignQueuedAt");
  if (!article) {
    const error = new Error("Actualité introuvable.");
    error.statusCode = 404;
    throw error;
  }
  if (article.whatsappCampaignRequested && !article.whatsappCampaignQueuedAt) {
    const error = new Error("L'envoi automatique de cette actualité est déjà en cours de préparation.");
    error.statusCode = 409;
    throw error;
  }
  if (!isWhatsAppCloudSendingEnabled()) {
    const error = new Error("L'envoi WhatsApp Cloud n'est pas activé ou configuré.");
    error.statusCode = 503;
    throw error;
  }

  const result = await queueWhatsAppAnnouncementForStudents(article._id, uniqueStudentIds);
  if (result.queued > 0 && !article.whatsappCampaignQueuedAt) {
    await News.updateOne(
      { _id: article._id, whatsappCampaignRequested: { $ne: true } },
      { $set: { whatsappCampaignRequested: true, whatsappCampaignQueuedAt: new Date() } },
    );
  }
  void processWhatsAppJobs();
  res.status(202).json(result);
});

/* ── POST /api/news ───────────────────────────────────────────────────────────
   Réservé admin. L'image est obligatoire à la création — soit un lien Google
   Drive (normalisé côté serveur), soit une image base64 compressée côté
   client (voir imageCompression.js). Plus d'upload disque (multer) : le
   champ `image` arrive en JSON comme un simple champ texte. */
export const createNews = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const fields = validateNewsFields(body);
  const sendWhatsApp = validateWhatsAppCampaignFlag(body);
  validateCta(fields.ctaLabel, fields.ctaUrl);
  const image = await resolveStoredImageInput(
    validateText(body.image, "image", { required: true, maxLength: 5_000_000 }),
    { kind: "news" },
  );

  const article = await News.create({
    ...fields,
    image: normalizeNewsImage(image),
    author: req.user?.name || "admin",
    publishedAt: fields.publishedAt || Date.now(),
    status: fields.status || "published",
    whatsappCampaignRequested: sendWhatsApp,
    ...((fields.status || "published") === "published" ? { emailCampaignRequestedAt: new Date() } : {}),
  });

  res.status(201).json(article);
  // Notifications, e-mails et WhatsApp partent en arrière-plan (files avec
  // nouvel essai) : la publication n'attend aucun envoi.
  if (article.status === "published") {
    void processNewsEmailJobs();
    void processWhatsAppJobs();
  }
});

/* ── PUT /api/news/:id ─────────────────────────────────────────────────────────
   Réservé admin. Nouvelle image optionnelle : si non fournie, l'image
   existante est conservée. */
export const updateNews = asyncHandler(async (req, res) => {
  const article = await News.findById(req.params.id);
  if (!article) {
    const err = new Error("Actualité introuvable.");
    err.statusCode = 404;
    throw err;
  }

  const body = req.body || {};
  const fields = validateNewsFields(body, { partial: true });
  const sendWhatsApp = validateWhatsAppCampaignFlag(body);
  const previousStatus = article.status || "published";
  Object.assign(article, fields);
  if (body.sendWhatsApp !== undefined && !article.whatsappCampaignQueuedAt) {
    article.whatsappCampaignRequested = sendWhatsApp;
  }
  validateCta(article.ctaLabel, article.ctaUrl);
  if (body.image !== undefined) {
    const image = await resolveStoredImageInput(
      validateText(body.image, "image", { required: true, maxLength: 5_000_000 }),
      { kind: "news", id: article._id, current: article.image },
    );
    article.image = normalizeNewsImage(image);
  }

  const newlyPublished = previousStatus !== "published" && article.status === "published";
  // Une seule campagne e-mail par actualité, même après dépublication puis
  // republication ; les anciennes actualités (newsletter / annonce déjà
  // envoyées avant cette file) ne sont pas renvoyées.
  if (newlyPublished && !article.emailCampaignRequestedAt &&
      !article.newsletterCampaignSentAt && !article.publishedAnnouncementSentAt) {
    article.emailCampaignRequestedAt = new Date();
  }
  await article.save();
  forgetStoredImage("news", article._id);
  res.json(article);
  if (newlyPublished) void processNewsEmailJobs();
  if (article.status === "published" && article.whatsappCampaignRequested) {
    void processWhatsAppJobs();
  }
});

export const deleteNews = asyncHandler(async (req, res) => {
  const article = await News.findById(req.params.id);
  if (!article) {
    const err = new Error("Actualité introuvable.");
    err.statusCode = 404;
    throw err;
  }
  await article.deleteOne();
  forgetStoredImage("news", article._id);
  res.json({ message: "Actualité supprimée.", id: article._id });
});
