/* Images enregistrées en base64 (data URI) dans MongoDB : actualités, projets
   de la cérémonie, miniatures des témoignages vidéo, captures de témoignages,
   photos des avis d'événements. Les réponses publiques de l'API les
   remplacent par l'adresse /api/images/<type>/<id>?v=<version>, servie comme
   un vrai fichier image (voir services/storedImage.service.js) ; les vues
   admin et étudiant gardent le base64.
   Fonctions PURES (aucun accès base), testées dans tests/storedImage.test.js. */
import { createHash } from "node:crypto";

export const STORED_IMAGE_ROUTE = "/api/images";

// <type> de l'adresse → champ enregistré (le chargement est dans le service).
export const STORED_IMAGE_KINDS = Object.freeze([
  "news",           // News.image
  "ceremony",       // CeremonyProject.coverImage
  "testimonial",    // SiteSettings.testimonialVideos[]._id → thumbnail
  "screenshot",     // TestimonialScreenshot.imageUrl
  "event-feedback", // EventFeedback.image
  "work", // StudentWork.thumbnail publié
  "action-video",   // SiteSettings._id → actionVideo.thumbnail
]);

export const IMMUTABLE_CACHE_CONTROL = "public, max-age=31536000, immutable";
export const SHORT_CACHE_CONTROL = "public, max-age=300";

export const STORED_IMAGE_NOT_FOUND = "Image introuvable : choisissez l'image à nouveau (fichier depuis votre PC ou lien Google Drive).";

// Même motif que decodeDataImage (utils/linkPreview.js) : images matricielles
// uniquement (png, jpeg, webp, gif). Un SVG n'est jamais servi : il reste tel quel.
const RASTER_DATA_IMAGE = /^data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;
const OBJECT_ID = /^[a-f0-9]{24}$/i;
// Chemin /api/images/…, relatif ou dans une adresse absolue (n'importe quel hôte).
const STORED_IMAGE_PATH = /^(?:(?:https?:)?\/\/[^/?#\s]+)?\/api\/images(?:[/?#]|$)/i;
const STORED_IMAGE_URL = /^(?:(?:https?:)?\/\/[^/?#\s]+)?\/api\/images\/([a-z-]+)\/([a-f0-9]{24})\/?(?:[?#][^\s]*)?$/i;

export const isStoredImageKind = (kind) => STORED_IMAGE_KINDS.includes(kind);
export const isStoredImageId = (id) => OBJECT_ID.test(String(id ?? ""));

export function isStoredRasterImage(value) {
  return typeof value === "string" && RASTER_DATA_IMAGE.test(value);
}

// Version = 12 premiers caractères hexadécimaux du sha1 de la valeur enregistrée.
export function storedImageVersion(value) {
  return createHash("sha1").update(String(value)).digest("hex").slice(0, 12);
}

export function storedImageUrl(kind, id, value) {
  return `${STORED_IMAGE_ROUTE}/${kind}/${String(id).toLowerCase()}?v=${storedImageVersion(value)}`;
}

// Valeur publique d'un champ image : base64 matriciel → adresse /api/images ;
// tout le reste (lien Drive, /images/…, /uploads/…, https, SVG, "") inchangé.
export function publicImageValue(value, kind, id) {
  if (!id || !isStoredRasterImage(value)) return value;
  return storedImageUrl(kind, id, value);
}

/* Une de nos adresses d'image (relative ou absolue, avec ou sans ?v=)
   → { kind, id, version } ; null sinon. */
export function parseStoredImageUrl(value) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  const match = STORED_IMAGE_URL.exec(text);
  if (!match) return null;
  const kind = match[1].toLowerCase();
  if (!isStoredImageKind(kind)) return null;
  const version = /[?&]v=([^&#]*)/.exec(text)?.[1] || null;
  return { kind, id: match[2].toLowerCase(), version };
}

// Réponse GET /api/images : cache d'un an seulement pour la version courante.
export function storedImageCacheControl(requestedVersion, currentVersion) {
  return typeof requestedVersion === "string" && requestedVersion === currentVersion
    ? IMMUTABLE_CACHE_CONTROL
    : SHORT_CACHE_CONTROL;
}

// If-None-Match (liste, « * », préfixe W/ accepté : comparaison faible, RFC 9110).
export function etagMatches(ifNoneMatch, etag) {
  if (!ifNoneMatch || !etag) return false;
  const bare = (tag) => tag.trim().replace(/^W\//, "");
  return String(ifNoneMatch).split(",").some((tag) => tag.trim() === "*" || bare(tag) === bare(etag));
}

/* ── Réponses publiques ─────────────────────────────────────────────────────
   Objets simples (lean() ou toJSON()) ; le champ image est remplacé par son
   adresse, le reste de la réponse garde exactement sa forme. */
function withPublicImage(doc, field, kind) {
  if (!doc || typeof doc !== "object" || !(field in doc)) return doc;
  return { ...doc, [field]: publicImageValue(doc[field], kind, doc._id) };
}

export const publicNews = (article) => withPublicImage(article, "image", "news");
export const publicCeremonyProject = (project) => withPublicImage(project, "coverImage", "ceremony");
export const publicTestimonialScreenshot = (screenshot) => withPublicImage(screenshot, "imageUrl", "screenshot");
export const publicEventFeedback = (feedback) => withPublicImage(feedback, "image", "event-feedback");
export const publicTestimonialVideo = (video) => withPublicImage(video, "thumbnail", "testimonial");
export const publicStudentWork = (work) => withPublicImage(work, "thumbnail", "work");

// Forme de GET /api/settings (et de GET /api/settings/admin, sans conversion).
export function settingsPayload(settings) {
  return {
    _id: settings._id,
    actionVideo: settings.actionVideo,
    testimonialVideos: settings.testimonialVideos,
    communityAvatars: settings.communityAvatars,
    ceremonyEnabled: settings.ceremonyEnabled,
    createdAt: settings.createdAt,
    updatedAt: settings.updatedAt,
  };
}

export function publicSettings(settings) {
  const payload = settingsPayload(settings);
  const { actionVideo } = payload;
  return {
    ...payload,
    actionVideo: actionVideo && typeof actionVideo === "object"
      ? { ...actionVideo, thumbnail: publicImageValue(actionVideo.thumbnail, "action-video", payload._id) }
      : actionVideo,
    testimonialVideos: Array.isArray(payload.testimonialVideos)
      ? payload.testimonialVideos.map(publicTestimonialVideo)
      : payload.testimonialVideos,
  };
}

/* ── Garde-fou des écritures ────────────────────────────────────────────────
   Un formulaire rempli depuis une réponse publique peut renvoyer une adresse
   /api/images : on enregistre l'image qu'elle désigne, jamais l'adresse.
   Même contenu (kind + id) → valeur actuelle inchangée ; autre contenu →
   copie de son image ; introuvable → erreur 400. loadImage(kind, id) renvoie
   la valeur enregistrée (mêmes filtres que les pages publiques). */
export async function resolveImageInput(value, { kind, id, current, loadImage }) {
  if (typeof value !== "string" || !STORED_IMAGE_PATH.test(value.trim())) return value;
  const target = parseStoredImageUrl(value);
  if (target && id && target.kind === kind && target.id === String(id).toLowerCase()) {
    return current ?? "";
  }
  const stored = target ? await loadImage(target.kind, target.id) : null;
  if (!isStoredRasterImage(stored)) {
    throw Object.assign(new Error(STORED_IMAGE_NOT_FOUND), { statusCode: 400 });
  }
  return stored;
}
