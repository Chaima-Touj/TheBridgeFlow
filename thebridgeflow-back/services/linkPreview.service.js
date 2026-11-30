/* Aperçu des liens partagés : lit en base le contenu de la page demandée
   (formation, offre, événement, actualité, projet de la cérémonie) et produit
   le HTML destiné aux robots d'aperçu (voir utils/linkPreview.js). Seuls les
   contenus publics sont utilisés, avec les mêmes filtres que les pages
   publiques. Résultats gardés 10 minutes en mémoire. */
import mongoose from "mongoose";
import Formation from "../models/formation.model.js";
import Offer from "../models/offers.model.js";
import Event from "../models/event.model.js";
import News from "../models/news.model.js";
import CeremonyProject from "../models/ceremonyProject.model.js";
import { publicOfferFilter } from "../utils/offerQuery.js";
import {
  STATIC_PAGES,
  brandedPreviewTitle,
  cleanPath,
  decodeDataImage,
  matchPreviewRoute,
  previewImageUrl,
  previewText,
  renderPreviewHtml,
} from "../utils/linkPreview.js";

const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX_ENTRIES = 500;
const cache = new Map();

export const siteUrlFromEnv = (env = process.env) => String(env.CLIENT_URL || "https://9antra.tn").trim().replace(/\/+$/, "");

const isId = (value) => mongoose.isValidObjectId(value) && /^[a-f0-9]{24}$/i.test(String(value));
const publishedNews = { $or: [{ status: "published" }, { status: { $exists: false } }] };

// Contenus dont l'image peut être servie par /api/link-preview/image/<type>/<id>.
const IMAGE_SOURCES = {
  news: { model: News, field: "image", filter: publishedNews },
  ceremony: { model: CeremonyProject, field: "coverImage", filter: { status: "approuvé" } },
  formation: { model: Formation, field: "image", filter: {} },
  event: { model: Event, field: "image", filter: { status: "published" } },
};

async function resolvePreview(path, siteUrl) {
  const route = matchPreviewRoute(path);
  const image = (value, kind, id) => previewImageUrl({ siteUrl, image: value, kind, id });

  if (route.kind === "static") return { ...STATIC_PAGES[route.path], image: image("") };

  if (route.kind === "formation") {
    const formation = await Formation.findOne({ slug: route.param })
      .select("title description image trailerThumbnail").lean();
    if (formation) {
      return {
        title: brandedPreviewTitle(formation.title),
        description: previewText(formation.description) || STATIC_PAGES["/formations"].description,
        image: image(formation.image || formation.trailerThumbnail, "formation", formation._id),
        imageAlt: formation.title,
      };
    }
  }

  if (route.kind === "offer" && isId(route.param)) {
    const offer = await Offer.findOne({ _id: route.param, ...publicOfferFilter() })
      .select("title description location").lean();
    if (offer) {
      return {
        title: brandedPreviewTitle(offer.title),
        description: previewText(offer.description) || STATIC_PAGES["/offers"].description,
        image: image(""),
      };
    }
  }

  if (route.kind === "event" && isId(route.param)) {
    const event = await Event.findOne({ _id: route.param, status: "published" })
      .select("title description image").lean();
    if (event) {
      return {
        title: brandedPreviewTitle(event.title),
        description: previewText(event.description) || STATIC_PAGES["/events"].description,
        image: image(event.image, "event", event._id),
        imageAlt: event.title,
      };
    }
  }

  if (route.kind === "news" && isId(route.param)) {
    const article = await News.findOne({ _id: route.param, ...publishedNews })
      .select("title excerpt metaTitle metaDescription image").lean();
    if (article) {
      return {
        title: brandedPreviewTitle(article.metaTitle || article.title),
        description: previewText(article.metaDescription || article.excerpt) || STATIC_PAGES["/blog"].description,
        image: image(article.image, "news", article._id),
        imageAlt: article.title,
        type: "article",
      };
    }
  }

  if (route.kind === "ceremony" && isId(route.param)) {
    const project = await CeremonyProject.findOne({ _id: route.param, status: "approuvé" })
      .select("title description coverImage").lean();
    if (project) {
      return {
        title: brandedPreviewTitle(project.title),
        description: previewText(project.description) || STATIC_PAGES["/ceremonie"].description,
        image: image(project.coverImage, "ceremony", project._id),
        imageAlt: project.title,
      };
    }
  }

  // Page inconnue ou contenu non public : aperçu général du site.
  return { ...STATIC_PAGES["/"], image: image("") };
}

/** HTML d'aperçu pour le chemin demandé (« /formations/devops »). */
export async function buildLinkPreviewHtml(rawPath, { siteUrl = siteUrlFromEnv(), now = Date.now } = {}) {
  const path = cleanPath(rawPath);
  const key = `${siteUrl}|${path.toLowerCase()}`;
  const hit = cache.get(key);
  if (hit && hit.expiresAt > now()) return hit.html;

  const preview = await resolvePreview(path, siteUrl);
  const html = renderPreviewHtml({ siteUrl, path, ...preview });
  if (cache.size >= CACHE_MAX_ENTRIES) cache.delete(cache.keys().next().value);
  cache.set(key, { html, expiresAt: now() + CACHE_TTL_MS });
  return html;
}

export function clearLinkPreviewCache() {
  cache.clear();
}

/** Image base64 d'un contenu public → { contentType, buffer }, ou null. */
export async function loadPreviewImage(kind, id) {
  const source = IMAGE_SOURCES[kind];
  if (!source || !isId(id)) return null;
  const doc = await source.model.findOne({ _id: id, ...source.filter }).select(source.field).lean();
  return decodeDataImage(doc?.[source.field]);
}
