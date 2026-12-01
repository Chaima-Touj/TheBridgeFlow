import express from "express";
import { protect, authorize } from "../middleware/auth.middleware.js";
import {
  getSettings,
  getAdminSettings,
  updateSettings,
  addTestimonialVideo,
  updateTestimonialVideo,
  deleteTestimonialVideo,
  reorderTestimonialVideos,
} from "../controllers/siteSettings.controller.js";

const router = express.Router();

// ─── Lecture — publique (landing page) ──────────────────────────────────────
// Miniatures base64 remplacées par leur adresse /api/images (voir utils/storedImage.js).
router.get("/", getSettings);
// Document complet (base64 compris) pour les formulaires du dashboard.
router.get("/admin", protect, authorize("admin"), getAdminSettings);

// ─── Écriture — réservée à l'admin ──────────────────────────────────────────
router.patch("/", protect, authorize("admin"), updateSettings);

// ─── Témoignages vidéo — CRUD par témoignage, réservé admin ────────────────
router.post("/testimonials",       protect, authorize("admin"), addTestimonialVideo);
// Ordre d'affichage (glisser-déposer) — déclaré avant les routes /:id.
router.put("/testimonials/order",  protect, authorize("admin"), reorderTestimonialVideos);
router.patch("/testimonials/:id",  protect, authorize("admin"), updateTestimonialVideo);
router.delete("/testimonials/:id", protect, authorize("admin"), deleteTestimonialVideo);

export default router;
