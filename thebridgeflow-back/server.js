import dotenv from "dotenv";
dotenv.config();

import express from "express";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import rateLimit from "express-rate-limit";
import cookieParser from "cookie-parser";
import path from "path";
import { fileURLToPath } from "url";

import connectDB from "./config/db.js";
import Formation from "./models/formation.model.js";
import Offer from "./models/offers.model.js";
import Event from "./models/event.model.js";
import News from "./models/news.model.js";
import StudentWork from "./models/studentWork.model.js";
import { publicOfferFilter } from "./utils/offerQuery.js";
import { buildSitemapXml, createTtlCache, SITEMAP_CACHE_TTL_MS } from "./utils/sitemap.js";
import { shouldSkipCompression } from "./utils/compressionFilter.js";
import asyncHandler from "./utils/asyncHandler.js";
import { verifyEmailConfig } from "./services/email.service.js";
import { mongoSanitize } from "./middleware/sanitize.middleware.js";
import authRoutes from "./routes/auth.routes.js";
import offersRoutes from "./routes/offers.routes.js";
import applicationsRoutes from "./routes/applications.routes.js";
import messagesRoutes       from "./routes/messages.routes.js";
import conversationsRoutes  from "./routes/conversations.routes.js";
import notificationsRoutes from "./routes/notifications.routes.js";
import aiRoutes from "./routes/ai.routes.js";
import favoritesRoutes from "./routes/favorites.routes.js";
import interviewsRoutes from "./routes/interviews.routes.js";
import { notFound, errorHandler } from "./middleware/error.middleware.js";
import formationRoutes  from "./routes/formation.routes.js";
import enrollmentRoutes        from "./routes/enrollment.routes.js";
import enrollmentRequestRoutes from "./routes/enrollmentRequest.routes.js";
import adminRoutes             from "./routes/admin.routes.js";
import statsRoutes             from "./routes/stats.routes.js";
import newsRoutes              from "./routes/news.routes.js";
import trackRoutes             from "./routes/track.routes.js";
import settingsRoutes          from "./routes/settings.routes.js";
import testimonialScreenshotRoutes from "./routes/testimonialScreenshot.routes.js";
import driveProxyRoutes            from "./routes/driveProxy.routes.js";
import driveVideoRoutes            from "./routes/driveVideo.routes.js";
import { warmDriveVideoCache }     from "./services/driveVideoCache.service.js";
import ceremonyRoutes              from "./routes/ceremony.routes.js";
import eventsRoutes                from "./routes/events.routes.js";
import newsletterRoutes            from "./routes/newsletter.routes.js";
import contactMessagesRoutes       from "./routes/contactMessages.routes.js";
import pfePackRegistrationRoutes   from "./routes/pfePackRegistration.routes.js";
import hackathonParticipantRoutes from "./routes/hackathonParticipant.routes.js";
import eventParticipationRoutes   from "./routes/eventParticipationRequests.routes.js";
import mediaUploadRoutes          from "./routes/mediaUpload.routes.js";
import linkPreviewRoutes          from "./routes/linkPreview.routes.js";
import seoRoutes                  from "./routes/seo.routes.js";
import storedImageRoutes          from "./routes/storedImage.routes.js";
import studentWorkRoutes          from "./routes/studentWork.routes.js";
import whatsappRoutes             from "./routes/whatsapp.routes.js";
import whatsappWebhookRoutes      from "./routes/whatsappWebhook.routes.js";
import { cleanupUnusedUploads }   from "./controllers/siteSettings.controller.js";
import { startNewsletterWorker } from "./services/newsletter.service.js";
import { startEventReminderWorker } from "./services/eventReminder.service.js";
import { startPfePackCallbackWorker } from "./services/pfePackCallback.service.js";
import { startIndexNowJob } from "./services/indexNow.service.js";
import { migrateLegacyContactMessages } from "./services/legacyContactMigration.service.js";
import { redactStoredPageVisitPaths } from "./services/pageVisitRedaction.service.js";
import { isPrivateUploadPath } from "./utils/privateUploads.js";
import { startWhatsAppWorker, startWhatsAppWebhookWorker } from "./services/whatsappCloud.service.js";
import { backfillWhatsAppConversations } from "./services/whatsappInbox.service.js";
import { startNewsEmailWorker } from "./services/newsEmail.service.js";
import { logWhatsAppConfigWarnings } from "./utils/whatsappConfig.js";

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ─── Render (reverse proxy) ────────────────────────────────────────────────────
// Nécessaire pour que express-rate-limit lise correctement l'IP cliente via
// X-Forwarded-For derrière le proxy de Render, sans quoi il lève
// ERR_ERL_UNEXPECTED_X_FORWARDED_FOR.
app.set("trust proxy", 1);

// ─── Sécurité HTTP headers ────────────────────────────────────────────────────
app.use(helmet());

// ─── Compression gzip/brotli (JSON de l'API, sitemap.xml) ───────────────────
// Jamais sur les vidéos (type video/*, /api/drive-video, /uploads/testimonials,
// toute requête Range) : voir utils/compressionFilter.js. Le reste suit le
// filtre par défaut (types compressibles uniquement).
app.use(compression({
  filter: (req, res) => !shouldSkipCompression(req, res) && compression.filter(req, res),
}));

// ─── CORS ─────────────────────────────────────────────────────────────────────
const allowedOrigins = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  // Domaine Render réel du frontend déployé.
  "https://the-bridge-flow.onrender.com",
  // Anciens noms du service Render — à retirer une fois confirmé que plus rien
  // n'en dépend côté prod.
  "https://the-bridge-flow-app.onrender.com",
  "https://stage-flow-app.onrender.com",
  "https://9antra.tn",
  // Même site saisi avec « www » (le frontend redirige vers 9antra.tn, mais
  // les premières requêtes ou un navigateur qui complète l'adresse avec www
  // ne doivent jamais être bloqués).
  "https://www.9antra.tn",
];

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error("Not allowed by CORS"));
    }
  },
  credentials: true,
}));

// ─── Rate limiting ────────────────────────────────────────────────────────────
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  message: { message: "Trop de tentatives, réessayez dans 15 minutes." },
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => process.env.NODE_ENV !== "production",
});

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => /^\/api\/student-works\/[^/]+\/file(?:\?|$)/.test(req.originalUrl),
});

// Dédié à /api/drive-thumbnail : un seul chargement de la Landing Page
// déclenche déjà ~28 requêtes de vignettes simultanées (VideoTestimonialCarousel,
// 3 catégories confondues) — ça sature rapidement le quota de apiLimiter,
// partagé avec toutes les autres routes /api/*. Plafond dédié plus permissif,
// fenêtre plus courte, pour ne pas priver le reste du site de son propre quota.
const thumbnailLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
});

// Dédié à /api/drive-video : le lecteur <video> envoie plusieurs requêtes
// Range par vidéo regardée (démarrage, avance rapide...).
const videoLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
});

// Rendu SEO (/api/link-preview, /api/seo) : le nginx du front demande l'en-tête
// de la page à CHAQUE affichage d'une page HTML (SSI) et le document complet à
// chaque passage d'un robot ; tout arrive donc de la même adresse (le front).
// Plafond très large pour ne jamais bloquer le trafic normal (réponses en
// cache mémoire 10 minutes), indépendant de apiLimiter.
const seoLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 20000,
  standardHeaders: true,
  legacyHeaders: false,
});

// API WhatsApp de l'admin (routes réservées aux administrateurs) : la
// messagerie interroge la liste, le fil ouvert et le badge du menu toutes les
// 10 s (~270 requêtes / 15 min par onglet), ce qui épuiserait le quota partagé
// de apiLimiter. Plafond dédié, indépendant du reste de l'API.
const whatsappAdminLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 2000,
  standardHeaders: true,
  legacyHeaders: false,
});

// Envoi des vidéos de témoignages depuis le PC (admin) : morceaux de 8 Mo, soit
// ~40 requêtes pour une vidéo de 300 Mo — plafond dédié, indépendant de apiLimiter.
const mediaUploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
});

// Dédié à /api/images (images base64 des contenus publics) : la Landing Page
// seule en demande ~45 (affiches des témoignages vidéo, actualités…), et les
// visiteurs d'un même réseau mobile partagent souvent la même adresse IP.
// Images servies depuis la mémoire puis gardées un an par le navigateur ;
// plafond large, indépendant de apiLimiter (qui ne s'applique pas ici).
const imageLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 2000,
  standardHeaders: true,
  legacyHeaders: false,
});

// ─── Parsers ──────────────────────────────────────────────────────────────────
// Le webhook WhatsApp doit conserver les octets exacts du corps pour vérifier
// X-Hub-Signature-256 avant tout parsing JSON.
app.use("/webhooks/whatsapp", express.raw({ type: "application/json", limit: "1mb" }), whatsappWebhookRoutes);

// Suivi des visites : quelques champs de 200 caractères au plus, corps JSON
// limité à 4 ko (déclaré avant le parseur global, qui ignore ensuite un corps
// déjà lu). Au-delà : 413.
app.use("/api/track", express.json({ limit: "4kb" }));
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// ─── Protection NoSQL injection (compatible Express 5) ────────────────────────
app.use(mongoSanitize);
// reCAPTCHA : appliqué route par route (connexion, inscription, formulaires publics),
// voir verifyRecaptcha dans routes/auth, contactMessages, newsletter et pfePackRegistration.

// ─── Uploads statiques ───────────────────────────────────────────────────────
// helmet() applique par défaut Cross-Origin-Resource-Policy: same-origin, ce
// qui bloque silencieusement (ERR_BLOCKED_BY_RESPONSE.NotSameOrigin) tout
// <img src> chargé depuis le frontend (autre origine en dev : 5173 vs 5000).
// Un <a href> de téléchargement direct n'est pas concerné (navigation, pas
// sous-ressource) — d'où le bug resté invisible jusqu'à l'ajout d'images
// news affichées en <img>. On ré-ouvre CORP uniquement sur /uploads.
// Vidéos de témoignages envoyées depuis le PC : nom unique et jamais modifié
// (une nouvelle vidéo = un nouveau fichier), donc mises en cache longtemps.
app.use("/uploads/testimonials", express.static(path.join(__dirname, "uploads", "testimonials"), {
  immutable: true,
  maxAge: "30d",
  setHeaders: (res) => {
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  },
}));
// Les documents privés et les morceaux incomplets ne sont jamais servis par
// la racine statique. Les téléchargements passent par les routes protégées.
// Le chemin est décodé et normalisé comme le fait express.static, sinon
// « /uploads/%70rivate/… » ou « /uploads/./private/… » passerait ce filtre.
app.use("/uploads", (req, res, next) => isPrivateUploadPath(req.path) ? res.status(404).end() : next());
app.use("/uploads", express.static(path.join(__dirname, "uploads"), {
  setHeaders: (res) => {
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  },
}));

app.get("/", (req, res) => {
  res.json({ message: "🚀 9antra.tn API is running!" });
});

// ─── Sitemap XML — public, sans middleware protect. Généré par
// utils/sitemap.js à partir des contenus publics (mêmes filtres que les listes
// publiques), gardé en mémoire 10 minutes. Les <loc> pointent vers le FRONTEND
// (CLIENT_URL), pas vers cette API — même convention que les liens email
// existants (voir email.service.js, auth.controller.js).
const sitemapCache = createTtlCache(async () => {
  const [formations, offers, events, news, studentWorks] = await Promise.all([
    Formation.find().select("slug updatedAt").lean(),
    // Même filtre que GET /api/offers (offers.controller.js getOffers).
    Offer.find(publicOfferFilter()).select("_id updatedAt").lean(),
    // Événements publiés uniquement (brouillons, annulés et archivés exclus).
    Event.find({ status: "published" }).select("_id updatedAt").lean(),
    // Même filtre que GET /api/news (news.controller.js getAllNews).
    News.find({ $or: [{ status: "published" }, { status: { $exists: false } }] }).select("_id updatedAt").lean(),
    StudentWork.find({ isPublished: true }).select("_id kind updatedAt").lean(),
  ]);
  return buildSitemapXml({
    siteUrl: process.env.CLIENT_URL || "http://localhost:5173",
    formations, offers, events, news, studentWorks,
  });
}, {
  ttlMs: SITEMAP_CACHE_TTL_MS,
  onStaleError: (error) => console.error("[sitemap] Régénération impossible, version précédente servie", { message: error.message }),
});

app.get("/sitemap.xml", asyncHandler(async (req, res) => {
  const xml = await sitemapCache.get();
  res.set("Content-Type", "application/xml");
  res.send(xml);
}));

// ─── Routes ───────────────────────────────────────────────────────────────────
app.use("/api/auth",          authLimiter, authRoutes);
app.use("/api/offers",        apiLimiter,  offersRoutes);
app.use("/api/applications",  apiLimiter,  applicationsRoutes);
app.use("/api/messages",       apiLimiter,  messagesRoutes);
app.use("/api/conversations",  apiLimiter,  conversationsRoutes);
app.use("/api/notifications", apiLimiter,  notificationsRoutes);
app.use("/api/ai",            apiLimiter,  aiRoutes);
app.use("/api/favorites",     apiLimiter,  favoritesRoutes);
app.use("/api/interviews",    apiLimiter,  interviewsRoutes);
app.use("/api/formations",  apiLimiter, formationRoutes);
app.use("/api/enrollments",         apiLimiter, enrollmentRoutes);
app.use("/api/enrollment-requests", apiLimiter, enrollmentRequestRoutes);
app.use("/api/admin",               apiLimiter, adminRoutes);
app.use("/api/stats",               apiLimiter, statsRoutes);
app.use("/api/news",                apiLimiter, newsRoutes);
app.use("/api/whatsapp",            whatsappAdminLimiter, whatsappRoutes);
app.use("/api/track",               apiLimiter, trackRoutes);
app.use("/api/settings",            apiLimiter, settingsRoutes);
app.use("/api/testimonial-screenshots", apiLimiter, testimonialScreenshotRoutes);
app.use("/api/drive-thumbnail",     thumbnailLimiter, driveProxyRoutes);
app.use("/api/drive-video",         videoLimiter, driveVideoRoutes);
app.use("/api/images",              imageLimiter, storedImageRoutes);
app.use("/api/student-works",       apiLimiter, studentWorkRoutes);
app.use("/api/ceremony",            apiLimiter, ceremonyRoutes);
app.use("/api/events",              apiLimiter, eventsRoutes);
app.use("/api/newsletter",          apiLimiter, newsletterRoutes);
app.use("/api/contact-messages",    apiLimiter, contactMessagesRoutes);
app.use("/api/pfe-pack/registrations", apiLimiter, pfePackRegistrationRoutes);
app.use("/api/hackathon/participants", apiLimiter, hackathonParticipantRoutes);
app.use("/api/event-participation-requests", apiLimiter, eventParticipationRoutes);
app.use("/api/media-uploads",       mediaUploadLimiter, mediaUploadRoutes);
app.use("/api/link-preview",        seoLimiter, linkPreviewRoutes);
app.use("/api/seo",                 seoLimiter, seoRoutes);


// ─── Gestion des erreurs ──────────────────────────────────────────────────────
app.use(notFound);
app.use(errorHandler);

// ─── Rejets non catchés ───────────────────────────────────────────────────────
process.on("unhandledRejection", (err) => {
  console.error("❌ UnhandledRejection:", err.message);
  process.exit(1);
});

const PORT = process.env.PORT || 5000;

connectDB().then(() => {
  startNewsletterWorker();
  startNewsEmailWorker();
  // Avertit (sans jamais afficher de valeur) si WhatsApp est désactivé ou incomplet.
  logWhatsAppConfigWarnings();
  startWhatsAppWorker();
  startWhatsAppWebhookWorker();
  // Messagerie admin : conversations reconstruites à partir des messages déjà
  // reçus (une seule fois par numéro, idempotent, en arrière-plan).
  backfillWhatsAppConversations()
    .then((report) => {
      if (report.created) console.log("[whatsapp-inbox] Conversations créées à partir des messages reçus :", report);
    })
    .catch((error) => console.error("[whatsapp-inbox] Reprise des conversations : échec", { message: error.message }));
  startEventReminderWorker();
  startPfePackCallbackWorker();
  // IndexNow : pages publiques modifiées signalées aux moteurs (production seulement).
  startIndexNowJob();
  // Anciens « Messages du site » → demandes de participation (une seule fois,
  // idempotent, en arrière-plan : ne bloque pas le démarrage).
  migrateLegacyContactMessages()
    .then((report) => {
      if (report.total) console.log("[migration] Messages du site :", report);
    })
    .catch((error) => console.error("[migration] Messages du site : échec", { message: error.message }));
  // Anciennes visites enregistrées avec un jeton (réinitialisation, désinscription)
  // ou un email (vérification) dans le chemin : réécrites sous forme masquée
  // (idempotent, en arrière-plan : ne bloque pas le démarrage).
  redactStoredPageVisitPaths()
    .then((report) => {
      if (report.total) console.log("[migration] Chemins de visites masqués :", report);
    })
    .catch((error) => console.error("[migration] Masquage des visites : échec", { message: error.message }));
  // Vidéos envoyées depuis le PC puis jamais enregistrées (formulaire annulé).
  cleanupUnusedUploads()
    .then((removed) => {
      if (removed.videos || removed.parts || removed.works) console.log("[media-uploads] Fichiers inutilisés supprimés :", removed);
    })
    .catch((error) => console.error("[media-uploads] Nettoyage : échec", { message: error.message }));
  app.listen(PORT, () => {
    console.log("─────────────────────────────────────");
    console.log(`🚀 Server running on port ${PORT}`);
    console.log(`📡 API: http://localhost:${PORT}`);
    console.log("─────────────────────────────────────");
    // Vidéos témoignages Drive mises en cache en arrière-plan (ne bloque rien).
    warmDriveVideoCache();
  });

  // Diagnostic de la configuration email (API Brevo) au démarrage — ne bloque pas
  // le démarrage du serveur si ça échoue.
  verifyEmailConfig();
});
