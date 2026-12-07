/* Rendu SEO serveur : lit en base les contenus publics nécessaires à la page
   demandée (mêmes filtres que les API publiques, lecture seule) et les passe
   aux fonctions pures :
   - utils/seoPages.js : titre, description, robots, JSON-LD, contenu ;
   - utils/linkPreview.js : en-tête inclus par le nginx (SSI) et document
     complet servi aux robots sans JavaScript ;
   - utils/llmsTxt.js : llms.txt et llms-full.txt.
   Résultats gardés 10 minutes en mémoire : par page, et par liste partagée
   entre pages (formations, actualités…). Une erreur de lecture n'est jamais
   mise en cache : le contrôleur répond 503 et le nginx garde ses valeurs
   par défaut. */
import mongoose from "mongoose";
import Formation from "../models/formation.model.js";
import Offer from "../models/offers.model.js";
import Event from "../models/event.model.js";
import News from "../models/news.model.js";
import CeremonyProject from "../models/ceremonyProject.model.js";
import CeremonySettings from "../models/ceremonySettings.model.js";
import StudentWork from "../models/studentWork.model.js";
import { publicOfferFilter, DEFAULT_OFFER_SORT } from "../utils/offerQuery.js";
import { getEventPeriodFilter } from "../utils/eventPeriodFilter.js";
import { createTtlCache } from "../utils/sitemap.js";
import {
  contentImage, decodeDataImage, matchSeoRoute, renderDocumentHtml, renderHeadHtml, siteUrlFromEnv,
} from "../utils/linkPreview.js";
import { ROUTE_DATA, buildSeoPage } from "../utils/seoPages.js";
import { buildLlmsTxt } from "../utils/llmsTxt.js";

export { siteUrlFromEnv };

export const SEO_CACHE_TTL_MS = 10 * 60 * 1000;
const PAGE_CACHE_MAX_ENTRIES = 500;
// Taille de la première page de /offers (OffersPage.jsx : PAGE_SIZE).
const OFFERS_PAGE_SIZE = 9;

const publishedNews = () => ({ $or: [{ status: "published" }, { status: { $exists: false } }] });
// Même contrôle que mongoose pour un _id (24 hexadécimaux ou 12 octets) : sinon l'API répond 400.
const isCastableId = (value) => mongoose.isValidObjectId(value);
const isObjectIdHex = (value) => /^[a-f\d]{24}$/i.test(String(value ?? ""));

/* Base déconnectée : échec immédiat plutôt que l'attente de mongoose (10 s),
   car le nginx attend l'en-tête avant d'envoyer chaque page. Les listes déjà
   chargées restent servies (createTtlCache), sinon le nginx garde ses valeurs
   par défaut. */
function requireDatabase() {
  if (mongoose.connection.readyState !== 1) throw new Error("Base de données indisponible.");
}

// Champs publics d'un événement (events.controller.js, publicProjection) + updatedAt.
const EVENT_FIELDS = "title description image category startsAt endsAt timezone mode location capacity registrationRequired registrationCount status createdAt updatedAt";
const FORMATION_FIELDS = "title slug description duration price level mode certificate image trailerThumbnail technologies features faq weeks supervision updatedAt";
const OFFER_FIELDS = "title description translations domain location duration type skills nbrInterns isActive createdAt updatedAt";
const NEWS_LIST_FIELDS = "title excerpt category image publishedAt updatedAt";
const WORK_FIELDS = "kind reportType title summary university year company domain technologies thumbnail updatedAt";

// Image déjà résolue (adresse absolue + dimensions) : le base64 n'est pas gardé en mémoire.
function picture(siteUrl, value, kind, id) {
  const image = contentImage({ siteUrl, value, kind, id });
  return image ? { url: image.url, ...(image.width ? { width: image.width, height: image.height } : {}) } : null;
}

// Semaines du programme : seulement ce qui est affiché (pas les liens des vidéos).
const lightWeeks = (weeks) => (Array.isArray(weeks) ? weeks : [])
  .map((week) => ({ week: week?.week, phase: week?.phase || "", content: week?.content || "", videoTitle: week?.videoTitle || "" }));

async function currentCeremonyEdition() {
  const settings = await CeremonySettings.findOne().select("edition").lean();
  // Pas encore de réglages : valeur par défaut du modèle (rien n'est créé ici).
  return settings?.edition ?? CeremonySettings.schema.path("edition").defaultValue;
}

/* ── Listes partagées entre pages (une instance par adresse de site) ──────── */
function createDatasets(siteUrl) {
  const ttl = (load) => createTtlCache(() => {
    requireDatabase();
    return load();
  }, {
    ttlMs: SEO_CACHE_TTL_MS,
    onStaleError: (error) => console.error("[seo] Lecture impossible, version précédente servie", { message: error.message }),
  });
  return {
    // GET /api/formations : toutes, dans l'ordre naturel de la collection.
    formations: ttl(async () => {
      const formations = await Formation.find().select(FORMATION_FIELDS).lean();
      return formations.map((formation) => ({
        ...formation,
        weeks: lightWeeks(formation.weeks),
        supervision: lightWeeks(formation.supervision),
      }));
    }),
    // Première page de /offers (tri « recent ») et nombre d'offres publiques.
    offers: ttl(async () => {
      const [offers, offerTotal] = await Promise.all([
        Offer.find(publicOfferFilter()).sort(DEFAULT_OFFER_SORT).limit(OFFERS_PAGE_SIZE).select(OFFER_FIELDS).lean(),
        Offer.countDocuments(publicOfferFilter()),
      ]);
      return { offers, offerTotal };
    }),
    // Onglet « À venir » de /events.
    events: ttl(() => Event.find({ status: "published", ...getEventPeriodFilter("upcoming", new Date()) })
      .sort({ startsAt: 1 }).select(EVENT_FIELDS).lean()),
    // GET /api/news : publiées, de la plus récente à la plus ancienne.
    news: ttl(async () => {
      const news = await News.find(publishedNews()).sort({ publishedAt: -1 }).select(NEWS_LIST_FIELDS).lean();
      return news.map(({ image, ...article }) => ({ ...article, picture: picture(siteUrl, image, "news", article._id) }));
    }),
    // Projets approuvés de l'édition en cours (sans auteur : jamais de nom d'étudiant).
    ceremonyProjects: ttl(async () => {
      const edition = await currentCeremonyEdition();
      const projects = await CeremonyProject.find({ status: "approuvé", edition })
        .sort({ createdAt: -1 }).select("title description technologies coverImage").lean();
      return projects.map(({ coverImage, ...project }) => ({ ...project, picture: picture(siteUrl, coverImage, "ceremony", project._id) }));
    }),
    // Éditions passées ayant des projets approuvés.
    ceremonyEditions: ttl(async () => {
      const edition = await currentCeremonyEdition();
      const groups = await CeremonyProject.aggregate([
        { $match: { edition: { $lt: edition }, status: "approuvé" } },
        { $group: { _id: "$edition", projectCount: { $sum: 1 } } },
        { $sort: { _id: -1 } },
      ]);
      return groups.map((group) => ({ edition: group._id, projectCount: group.projectCount }));
    }),
    // Présentations et rapports publiés (GET /api/student-works?kind=…).
    studentWorks: ttl(async () => {
      const works = await StudentWork.find({ isPublished: true }).sort({ order: 1, createdAt: -1 }).select(WORK_FIELDS).lean();
      return works.map(({ thumbnail, ...work }) => ({ ...work, picture: picture(siteUrl, thumbnail, "work", work._id) }));
    }),
  };
}

const datasetsBySite = new Map();
function datasets(siteUrl) {
  if (!datasetsBySite.has(siteUrl)) datasetsBySite.set(siteUrl, createDatasets(siteUrl));
  return datasetsBySite.get(siteUrl);
}

async function loadLists(names, siteUrl) {
  const sets = datasets(siteUrl);
  const data = {};
  await Promise.all(names.map(async (name) => {
    const value = await sets[name].get();
    if (name === "offers") Object.assign(data, value);
    else data[name] = value;
  }));
  return data;
}

/* ── Contenu d'une page de détail (mêmes filtres que l'API publique) ────── */
async function loadDetail(route) {
  requireDatabase();
  const { kind, param } = route;
  if (kind === "formation") {
    const formation = await Formation.findOne({ slug: param }).select(FORMATION_FIELDS).lean();
    return { formation };
  }
  if (kind === "offer") {
    // GET /api/offers/:id ne filtre pas : une offre désactivée reste lisible, mais non indexée.
    const offer = isCastableId(param) ? await Offer.findById(param).select(OFFER_FIELDS).lean() : null;
    return { offer, offerPublic: Boolean(offer) && (offer.isActive === true || offer.isActive === undefined) };
  }
  if (kind === "event") {
    const event = isCastableId(param)
      ? await Event.findOne({ _id: param, status: { $in: ["published", "cancelled"] } }).select(EVENT_FIELDS).lean()
      : null;
    return { event };
  }
  if (kind === "news") {
    if (!isCastableId(param)) return { article: null, invalidId: true };
    const article = await News.findOne({ _id: param, ...publishedNews() }).lean();
    return { article };
  }
  if (kind === "ceremonyProject") {
    if (!isCastableId(param)) return { ceremonyProject: null };
    const edition = await currentCeremonyEdition();
    const ceremonyProject = await CeremonyProject.findOne({ _id: param, status: "approuvé", edition })
      .select("title description technologies coverImage").lean();
    return { ceremonyProject };
  }
  if (kind === "ceremonyEdition") {
    const edition = Number(param);
    const current = await currentCeremonyEdition();
    if (!Number.isFinite(edition) || edition >= current) return { editionProjects: [] };
    const editionProjects = await CeremonyProject.find({ edition, status: "approuvé" })
      .sort({ voteCount: -1 }).select("title description technologies").lean();
    return { editionProjects };
  }
  if (kind === "presentation" || kind === "report") {
    const studentWork = isObjectIdHex(param)
      ? await StudentWork.findOne({ _id: param, isPublished: true }).select(WORK_FIELDS).lean()
      : null;
    return { studentWork };
  }
  return {};
}

/* ── Cache des pages ──────────────────────────────────────────────────────
   Clé : type de page + paramètre gardé tel quel (un slug est sensible à la
   casse), ou chemin sans casse pour une page fixe (/faq et / gardent chacun
   leur data-path). Le client compare data-path sans tenir compte de la
   casse. Pages privées et adresses inconnues : jamais en cache (rendu
   immédiat, sans base). */
const pageCache = new Map();
const pending = new Map();

function cacheKey(siteUrl, route) {
  if (route.private || route.kind === "notFound") return null;
  return `${siteUrl}|${route.kind}|${route.param === undefined ? route.path.toLowerCase() : route.param}`;
}

async function computePage(route, siteUrl) {
  let data = {};
  if (ROUTE_DATA[route.kind]) data = await loadLists(ROUTE_DATA[route.kind], siteUrl);
  else if (route.param !== undefined) data = await loadDetail(route);
  return buildSeoPage(route, data, { siteUrl });
}

/** Page SEO du chemin demandé (« /formations/devops ») : voir utils/seoPages.js. */
export async function getSeoPage(rawPath, { siteUrl = siteUrlFromEnv(), now = Date.now } = {}) {
  const route = matchSeoRoute(rawPath);
  const key = cacheKey(siteUrl, route);
  if (!key) return buildSeoPage(route, {}, { siteUrl });

  const hit = pageCache.get(key);
  if (hit && hit.expiresAt > now()) return hit.page;
  if (pending.has(key)) return pending.get(key);

  const promise = computePage(route, siteUrl)
    .then((page) => {
      // Entrée la plus ancienne retirée au-delà de la limite (Map : ordre d'insertion).
      pageCache.delete(key);
      if (pageCache.size >= PAGE_CACHE_MAX_ENTRIES) pageCache.delete(pageCache.keys().next().value);
      pageCache.set(key, { page, expiresAt: now() + SEO_CACHE_TTL_MS });
      return page;
    })
    .finally(() => pending.delete(key));
  pending.set(key, promise);
  return promise;
}

/** Fragment <head> inclus par le nginx dans index.html (SSI). */
export async function buildSeoHeadHtml(rawPath, options = {}) {
  const siteUrl = options.siteUrl || siteUrlFromEnv();
  const page = await getSeoPage(rawPath, { ...options, siteUrl });
  return renderHeadHtml(page, { siteUrl });
}

/** Document HTML complet servi aux robots sans JavaScript. */
export async function buildLinkPreviewHtml(rawPath, options = {}) {
  const siteUrl = options.siteUrl || siteUrlFromEnv();
  const page = await getSeoPage(rawPath, { ...options, siteUrl });
  return renderDocumentHtml(page, { siteUrl });
}

/* ── llms.txt / llms-full.txt ─────────────────────────────────────────── */
const llmsCaches = new Map();

export async function buildLlmsText({ full = false, siteUrl = siteUrlFromEnv() } = {}) {
  const key = `${siteUrl}|${full ? "full" : "short"}`;
  if (!llmsCaches.has(key)) {
    llmsCaches.set(key, createTtlCache(async () => {
      const data = await loadLists(["formations", "offers", "events", "news", "studentWorks"], siteUrl);
      return buildLlmsTxt({ siteUrl, full, ...data });
    }, {
      ttlMs: SEO_CACHE_TTL_MS,
      onStaleError: (error) => console.error("[seo] llms.txt : lecture impossible, version précédente servie", { message: error.message }),
    }));
  }
  return llmsCaches.get(key).get();
}

export function clearLinkPreviewCache() {
  pageCache.clear();
  pending.clear();
  datasetsBySite.clear();
  llmsCaches.clear();
}

/* ── Image base64 d'un contenu public (/api/link-preview/image/:kind/:id) ── */
const IMAGE_SOURCES = {
  news: { model: News, field: "image", filter: publishedNews },
  ceremony: { model: CeremonyProject, field: "coverImage", filter: () => ({ status: "approuvé" }) },
  formation: { model: Formation, field: "image", filter: () => ({}) },
  event: { model: Event, field: "image", filter: () => ({ status: { $in: ["published", "cancelled"] } }) },
};

/** Image base64 d'un contenu public → { contentType, buffer }, ou null. */
export async function loadPreviewImage(kind, id) {
  const source = IMAGE_SOURCES[kind];
  if (!source || !isObjectIdHex(id)) return null;
  const doc = await source.model.findOne({ _id: id, ...source.filter() }).select(source.field).lean();
  return decodeDataImage(doc?.[source.field]);
}
