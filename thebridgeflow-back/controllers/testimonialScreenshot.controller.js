import TestimonialScreenshot from "../models/testimonialScreenshot.model.js";
import asyncHandler from "../utils/asyncHandler.js";
import { normalizeDriveUrl, isBase64Image } from "../utils/driveHelper.js";
import { forgetStoredImage, resolveStoredImageInput } from "../services/storedImage.service.js";
import { publicTestimonialScreenshot } from "../utils/storedImage.js";

// imageUrl peut être un lien Google Drive (normalisé), une image base64
// (compression côté client, voir imageCompression.js) ou un chemin statique
// existant (ex: /images/feedback-thumbs/img1.jpg, issu de la migration) —
// normalizeDriveUrl renvoie ce dernier inchangé (pas un lien Drive). Une
// adresse /api/images reçue est d'abord remplacée par l'image qu'elle désigne
// (voir resolveStoredImageInput) : jamais d'adresse /api/images en base.
async function normalizeImage(image, target) {
  const value = await resolveStoredImageInput(image, { kind: "screenshot", ...target });
  return isBase64Image(value) ? value : normalizeDriveUrl(value, "image");
}

// GET /api/testimonial-screenshots — public, triée par ordre d'affichage.
// Image base64 → adresse /api/images (voir utils/storedImage.js).
export const getAllTestimonialScreenshots = asyncHandler(async (req, res) => {
  const screenshots = await TestimonialScreenshot.find().sort({ order: 1, createdAt: 1 }).select("-__v");
  res.json(screenshots.map((screenshot) => publicTestimonialScreenshot(screenshot.toJSON())));
});

/* ── POST /api/testimonial-screenshots ────────────────────────────────────────
   Réservé admin. */
export const addTestimonialScreenshot = asyncHandler(async (req, res) => {
  const { imageUrl, name, order } = req.body;
  if (!imageUrl) {
    const err = new Error("Champ requis manquant : imageUrl.");
    err.statusCode = 400;
    throw err;
  }

  const screenshot = await TestimonialScreenshot.create({
    imageUrl: await normalizeImage(imageUrl),
    name:     name || "",
    order:    order !== undefined ? order : 0,
  });

  res.status(201).json(screenshot);
});

/* ── PATCH /api/testimonial-screenshots/:id ───────────────────────────────────
   Réservé admin. */
export const updateTestimonialScreenshot = asyncHandler(async (req, res) => {
  const screenshot = await TestimonialScreenshot.findById(req.params.id);
  if (!screenshot) {
    const err = new Error("Capture introuvable.");
    err.statusCode = 404;
    throw err;
  }

  const { imageUrl, name, order } = req.body;
  if (imageUrl !== undefined) {
    screenshot.imageUrl = await normalizeImage(imageUrl, { id: screenshot._id, current: screenshot.imageUrl });
  }
  if (name !== undefined)     screenshot.name = name;
  if (order !== undefined)    screenshot.order = order;

  await screenshot.save();
  forgetStoredImage("screenshot", screenshot._id);
  res.json(screenshot);
});

/* ── DELETE /api/testimonial-screenshots/:id ──────────────────────────────────
   Réservé admin. */
export const deleteTestimonialScreenshot = asyncHandler(async (req, res) => {
  const screenshot = await TestimonialScreenshot.findById(req.params.id);
  if (!screenshot) {
    const err = new Error("Capture introuvable.");
    err.statusCode = 404;
    throw err;
  }
  await screenshot.deleteOne();
  forgetStoredImage("screenshot", screenshot._id);
  res.json({ message: "Capture supprimée.", id: screenshot._id });
});
