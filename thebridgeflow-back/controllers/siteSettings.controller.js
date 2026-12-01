import SiteSettings from "../models/siteSettings.model.js";
import StudentWork from "../models/studentWork.model.js";
import asyncHandler  from "../utils/asyncHandler.js";
import { normalizeDriveUrl, isBase64Image } from "../utils/driveHelper.js";
import { warmDriveVideoCache } from "../services/driveVideoCache.service.js";
import { mediaStore } from "../services/mediaUpload.service.js";
import { reorderTestimonials } from "../utils/testimonialOrder.js";
import { createRefreshableValue } from "../utils/memoryCache.js";
import { publicSettings, settingsPayload } from "../utils/storedImage.js";
import { forgetStoredImage, resolveStoredImageInput } from "../services/storedImage.service.js";

// Document singleton : un seul SiteSettings existe en base — créé à la
// première lecture/écriture s'il n'existe pas encore.
async function getOrCreateSettings() {
  let settings = await SiteSettings.findOne();
  if (!settings) settings = await SiteSettings.create({});
  return settings;
}

const httpError = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });

// Miniature : base64 gardé tel quel (jamais passé à normalizeDriveUrl), lien
// Drive normalisé. Une adresse /api/images reçue est d'abord remplacée par
// l'image qu'elle désigne (voir resolveStoredImageInput).
async function storedThumbnail(thumbnail, target) {
  const value = await resolveStoredImageInput(thumbnail, target);
  return isBase64Image(value) ? value : normalizeDriveUrl(value, "image");
}

/* Réponse publique de GET /api/settings (miniatures base64 remplacées par
   leur adresse /api/images, voir utils/storedImage.js), gardée 60 s en
   mémoire et vidée à chaque écriture des réglages. */
const publicSettingsCache = createRefreshableValue(
  async () => publicSettings((await getOrCreateSettings()).toJSON()),
  { ttlMs: 60 * 1000 },
);

// Après chaque écriture : réponse publique et images servies à recalculer.
function settingsChanged(kind, id) {
  publicSettingsCache.clear();
  if (kind) forgetStoredImage(kind, id);
}

/* ── Vidéos envoyées depuis le PC (provider "upload") ─────────────────────────
   Le fichier a été publié au préalable par /api/media-uploads ; ici on vérifie
   seulement qu'il existe bien, puis on enregistre son adresse
   (/uploads/testimonials/<id>.<ext>). */
async function checkUploadedVideo(videoUpload) {
  if (typeof videoUpload !== "string" || !(await mediaStore.storedVideoExists(videoUpload))) {
    throw httpError("Vidéo envoyée introuvable : recommencez l'envoi depuis votre PC.");
  }
  return videoUpload;
}

const uploadedUrlOf = (media) => (media?.provider === "upload" && media.url ? media.url : "");

// Lien Drive : jamais le fournisseur "upload" (réservé aux fichiers envoyés).
const driveProvider = (provider) => (provider && provider !== "upload" ? provider : "google_drive");

function referencedUploads(settings) {
  return [settings?.actionVideo, ...(settings?.testimonialVideos || [])].map(uploadedUrlOf).filter(Boolean);
}

/* Supprime du disque les vidéos remplacées ou supprimées (si plus aucun
   témoignage ne les utilise), puis les envois abandonnés. Jamais bloquant :
   une erreur de nettoyage n'empêche pas la réponse. */
function releaseUploads(settings, urls = []) {
  const stillUsed = new Set(referencedUploads(settings));
  Promise.all(urls.filter((url) => url && !stillUsed.has(url)).map((url) => mediaStore.removeStoredVideo(url)))
    .then(() => mediaStore.cleanupOrphans(stillUsed))
    .catch((error) => console.warn("[media-uploads] Nettoyage impossible", { message: error.message }));
}

// Au démarrage du serveur : supprime les envois abandonnés (voir server.js).
export async function cleanupUnusedUploads() {
  // Seuls provider et url servent ici : jamais les miniatures (plusieurs Mo).
  const settings = await SiteSettings.findOne()
    .select("actionVideo.provider actionVideo.url testimonialVideos.provider testimonialVideos.url")
    .lean();
  const works = await StudentWork.find({ "media.provider": "upload" }).select("media.file").lean();
  return mediaStore.cleanupOrphans(referencedUploads(settings), {
    referencedWorkFiles: works.map((work) => work.media?.file).filter(Boolean),
  });
}

// GET /api/settings — public (landing page, témoignages, Pack PFE) : même
// forme qu'avant, miniatures base64 remplacées par leur adresse /api/images.
export const getSettings = asyncHandler(async (req, res) => {
  res.json(await publicSettingsCache.get());
});

// GET /api/settings/admin — réservé admin : document complet, base64 compris
// (formulaires du dashboard).
export const getAdminSettings = asyncHandler(async (req, res) => {
  const settings = await getOrCreateSettings();
  res.json(settingsPayload(settings));
});

/* ── PATCH /api/settings ──────────────────────────────────────────────────────
   Réservé admin. Normalise automatiquement actionVideo.driveUrl vers
   actionVideo.url (lien /preview) via normalizeDriveUrl, comme
   patchFormationTrailer pour Formation. actionVideo.videoUpload : vidéo
   envoyée depuis le PC (remplace le lien Drive).                             */
export const updateSettings = asyncHandler(async (req, res) => {
  const settings = await getOrCreateSettings();
  const { actionVideo, ceremonyEnabled } = req.body;

  if (ceremonyEnabled !== undefined && typeof ceremonyEnabled !== "boolean") {
    const err = new Error("Le champ ceremonyEnabled doit être un booléen.");
    err.statusCode = 400;
    throw err;
  }

  const previousUpload = uploadedUrlOf(settings.actionVideo);
  if (actionVideo !== undefined) {
    const { driveUrl, provider, thumbnail, videoUpload } = actionVideo;

    if (videoUpload) {
      if (videoUpload !== settings.actionVideo.url) settings.actionVideo.url = await checkUploadedVideo(videoUpload);
      settings.actionVideo.provider = "upload";
      settings.actionVideo.driveUrl = "";
    } else {
      if (driveUrl !== undefined) {
        settings.actionVideo.driveUrl = driveUrl;
        settings.actionVideo.url = normalizeDriveUrl(driveUrl, "video");
        settings.actionVideo.provider = driveProvider(provider);
      } else if (provider !== undefined && provider !== "upload") {
        settings.actionVideo.provider = provider;
      }
    }
    if (thumbnail !== undefined) {
      settings.actionVideo.thumbnail = await storedThumbnail(thumbnail, {
        kind: "action-video", id: settings._id, current: settings.actionVideo.thumbnail,
      });
    }
  }

  if (ceremonyEnabled !== undefined) settings.ceremonyEnabled = ceremonyEnabled;

  await settings.save();
  settingsChanged("action-video", settings._id);
  if (previousUpload && previousUpload !== settings.actionVideo.url) releaseUploads(settings, [previousUpload]);
  // Forme publique (sans les miniatures base64 : plusieurs Mo).
  res.json(publicSettings(settings.toJSON()));
});

/* ── POST /api/settings/testimonials ──────────────────────────────────────────
   Ajoute un témoignage vidéo (catégorie summer-camp/pfe/formation/unknown).
   Vidéo : lien Google Drive (driveUrl) ou vidéo envoyée depuis le PC
   (videoUpload). Réservé admin. */
export const addTestimonialVideo = asyncHandler(async (req, res) => {
  const { driveUrl, provider, thumbnail, category, videoUpload } = req.body;
  const cleanDriveUrl = typeof driveUrl === "string" ? driveUrl.trim() : "";
  if (!videoUpload && !cleanDriveUrl) {
    throw httpError("Ajoutez un lien Google Drive ou une vidéo depuis votre PC.");
  }
  const media = videoUpload
    ? { url: await checkUploadedVideo(videoUpload), provider: "upload", driveUrl: "" }
    : { driveUrl: cleanDriveUrl, url: normalizeDriveUrl(cleanDriveUrl, "video"), provider: driveProvider(provider) };

  const cleanThumbnail = thumbnail ? await storedThumbnail(thumbnail, { kind: "testimonial" }) : "";
  const settings = await getOrCreateSettings();
  settings.testimonialVideos.push({
    ...media,
    thumbnail: cleanThumbnail,
    category:  category || "unknown",
  });
  await settings.save();
  settingsChanged();
  // Met la nouvelle vidéo Drive en cache serveur en arrière-plan (lecture rapide).
  if (!videoUpload) warmDriveVideoCache();

  res.status(201).json(settings.testimonialVideos[settings.testimonialVideos.length - 1]);
});

/* ── PATCH /api/settings/testimonials/:id ─────────────────────────────────────
   Modifie un témoignage vidéo existant (lien Drive ↔ vidéo du PC, miniature,
   catégorie). L'ancienne vidéo envoyée depuis le PC est supprimée du disque
   quand elle est remplacée. Réservé admin. */
export const updateTestimonialVideo = asyncHandler(async (req, res) => {
  const settings = await getOrCreateSettings();
  const testimonial = settings.testimonialVideos.id(req.params.id);
  if (!testimonial) {
    const err = new Error("Témoignage introuvable.");
    err.statusCode = 404;
    throw err;
  }

  const { driveUrl, provider, thumbnail, category, videoUpload } = req.body;
  const previousUpload = uploadedUrlOf(testimonial);
  let driveChanged = false;
  if (videoUpload) {
    if (videoUpload !== testimonial.url) testimonial.url = await checkUploadedVideo(videoUpload);
    testimonial.provider = "upload";
    testimonial.driveUrl = "";
  } else if (driveUrl !== undefined) {
    const cleanDriveUrl = typeof driveUrl === "string" ? driveUrl.trim() : "";
    if (!cleanDriveUrl) throw httpError("Le lien Google Drive de la vidéo est requis.");
    testimonial.driveUrl = cleanDriveUrl;
    testimonial.url = normalizeDriveUrl(cleanDriveUrl, "video");
    testimonial.provider = driveProvider(provider);
    driveChanged = true;
  } else if (provider !== undefined && provider !== "upload" && testimonial.provider !== "upload") {
    testimonial.provider = provider;
  }
  if (thumbnail !== undefined) {
    testimonial.thumbnail = await storedThumbnail(thumbnail, {
      kind: "testimonial", id: testimonial._id, current: testimonial.thumbnail,
    });
  }
  if (category !== undefined)  testimonial.category = category;

  await settings.save();
  settingsChanged("testimonial", testimonial._id);
  if (previousUpload && previousUpload !== testimonial.url) releaseUploads(settings, [previousUpload]);
  if (driveChanged) warmDriveVideoCache();
  res.json(testimonial);
});

/* ── PUT /api/settings/testimonials/order ─────────────────────────────────────
   Ordre d'affichage des témoignages d'une catégorie, choisi par glisser-déposer
   dans le dashboard : { category, ids } avec tous les identifiants de la
   catégorie dans le nouvel ordre (voir utils/testimonialOrder.js). Réservé admin. */
export const reorderTestimonialVideos = asyncHandler(async (req, res) => {
  const { category, ids } = req.body || {};
  const settings = await getOrCreateSettings();
  const reordered = reorderTestimonials(settings.testimonialVideos, category, ids);
  settings.testimonialVideos = reordered.map((item) => item.toObject());
  try {
    await settings.save();
  } catch (error) {
    // Témoignage ajouté ou supprimé entre la lecture et l'enregistrement :
    // Mongoose refuse d'écraser la liste (contrôle de version) ; rien n'est perdu.
    if (error?.name === "VersionError") {
      throw httpError("La liste des témoignages a changé entre-temps : rechargez la page puis recommencez.", 409);
    }
    throw error;
  }
  settingsChanged();
  res.json({ category, ids });
});

/* ── DELETE /api/settings/testimonials/:id ────────────────────────────────────
   Supprime un témoignage vidéo (et sa vidéo envoyée depuis le PC, le cas
   échéant). Réservé admin. */
export const deleteTestimonialVideo = asyncHandler(async (req, res) => {
  const settings = await getOrCreateSettings();
  const testimonial = settings.testimonialVideos.id(req.params.id);
  if (!testimonial) {
    const err = new Error("Témoignage introuvable.");
    err.statusCode = 404;
    throw err;
  }

  const previousUpload = uploadedUrlOf(testimonial);
  testimonial.deleteOne();
  await settings.save();
  settingsChanged("testimonial", req.params.id);
  if (previousUpload) releaseUploads(settings, [previousUpload]);
  res.json({ message: "Témoignage supprimé.", id: req.params.id });
});
