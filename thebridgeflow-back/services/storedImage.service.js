/* Images base64 enregistrées en base, servies par GET /api/images/<type>/<id>
   (voir utils/storedImage.js). Seuls les contenus publics sont servis, avec
   les mêmes filtres que les listes publiques. Images décodées gardées en
   mémoire (LRU borné à 40 Mo), oubliées à chaque écriture du contenu. */
import News from "../models/news.model.js";
import CeremonyProject from "../models/ceremonyProject.model.js";
import SiteSettings from "../models/siteSettings.model.js";
import TestimonialScreenshot from "../models/testimonialScreenshot.model.js";
import EventFeedback from "../models/eventFeedback.model.js";
import Event from "../models/event.model.js";
import StudentWork from "../models/studentWork.model.js";
import { decodeDataImage } from "../utils/linkPreview.js";
import { createByteLru } from "../utils/memoryCache.js";
import {
  isStoredImageId,
  isStoredImageKind,
  isStoredRasterImage,
  resolveImageInput,
  storedImageVersion,
} from "../utils/storedImage.js";

const CACHE_MAX_BYTES = 40 * 1024 * 1024;
const CACHE_TTL_MS = 10 * 60 * 1000;

// Même filtre que GET /api/news (news.controller.js getAllNews).
const publishedNews = { $or: [{ status: "published" }, { status: { $exists: false } }] };

// Valeur enregistrée d'un contenu public (undefined/null s'il n'est pas public).
const STORED_IMAGE_LOADERS = {
  news: async (id) => (await News.findOne({ _id: id, ...publishedNews }).select("image").lean())?.image,
  // Projets approuvés, toutes éditions confondues (les archives sont publiques).
  ceremony: async (id) => (
    await CeremonyProject.findOne({ _id: id, status: "approuvé" }).select("coverImage").lean()
  )?.coverImage,
  // Projection positionnelle : seul le témoignage demandé est lu, jamais le
  // document entier (plusieurs Mo de miniatures).
  testimonial: async (id) => (
    await SiteSettings.findOne({ "testimonialVideos._id": id }, { "testimonialVideos.$": 1 }).lean()
  )?.testimonialVideos?.[0]?.thumbnail,
  screenshot: async (id) => (await TestimonialScreenshot.findById(id).select("imageUrl").lean())?.imageUrl,
  // Même filtre que GET /api/events/:id/feedbacks : avis publié d'un événement publié.
  "event-feedback": async (id) => {
    const feedback = await EventFeedback.findOne({ _id: id, isPublished: true }).select("image event").lean();
    if (!feedback || !(await Event.exists({ _id: feedback.event, status: "published" }))) return null;
    return feedback.image;
  },
  "action-video": async (id) => (
    await SiteSettings.findOne({ _id: id }).select("actionVideo.thumbnail").lean()
  )?.actionVideo?.thumbnail,
  work: async (id) => (await StudentWork.findOne({ _id: id, isPublished: true }).select("thumbnail").lean())?.thumbnail,
};

const imageCache = createByteLru({ maxBytes: CACHE_MAX_BYTES, ttlMs: CACHE_TTL_MS });
const pendingLoads = new Map();
let generation = 0;

const cacheKey = (kind, id) => `${kind}/${String(id).toLowerCase()}`;

/** Valeur enregistrée (chaîne base64, lien…) d'un contenu public, ou null. */
export async function loadStoredImageValue(kind, id) {
  if (!isStoredImageKind(kind) || !isStoredImageId(id)) return null;
  return (await STORED_IMAGE_LOADERS[kind](id)) ?? null;
}

/** Image servie : { contentType, buffer, version }, ou null (introuvable). */
export function loadStoredImage(kind, id) {
  if (!isStoredImageKind(kind) || !isStoredImageId(id)) return Promise.resolve(null);
  const key = cacheKey(kind, id);
  const cached = imageCache.get(key);
  if (cached) return Promise.resolve(cached);
  if (pendingLoads.has(key)) return pendingLoads.get(key);

  const startedAt = generation;
  const job = loadStoredImageValue(kind, id)
    .then((value) => {
      const decoded = isStoredRasterImage(value) ? decodeDataImage(value) : null;
      if (!decoded) return null;
      const image = { ...decoded, version: storedImageVersion(value) };
      // Écriture survenue pendant la lecture : l'image n'est pas gardée.
      if (startedAt === generation) imageCache.set(key, image, decoded.buffer.length);
      return image;
    })
    .finally(() => {
      if (pendingLoads.get(key) === job) pendingLoads.delete(key);
    });
  pendingLoads.set(key, job);
  return job;
}

/** À appeler après chaque écriture qui change une image ou sa visibilité. */
export function forgetStoredImage(kind, id) {
  generation += 1;
  if (id === undefined || id === null) return;
  const key = cacheKey(kind, id);
  imageCache.delete(key);
  pendingLoads.delete(key);
}

/** Garde-fou des écritures (voir resolveImageInput) : jamais d'adresse /api/images en base. */
export function resolveStoredImageInput(value, { kind, id, current }) {
  return resolveImageInput(value, { kind, id, current, loadImage: loadStoredImageValue });
}
