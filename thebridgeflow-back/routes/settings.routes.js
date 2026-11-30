import express from "express";
import { protect, authorize } from "../middleware/auth.middleware.js";
import {
  getSettings,
  updateSettings,
  addTestimonialVideo,
  updateTestimonialVideo,
  deleteTestimonialVideo,
  reorderTestimonialVideos,
} from "../controllers/siteSettings.controller.js";

const router = express.Router();

// ─── Lecture — publique (landing page) ──────────────────────────────────────
router.get("/", getSettings);

// ─── Écriture — réservée à l'admin ──────────────────────────────────────────
router.patch("/", protect, authorize("admin"), updateSettings);

// ─── Témoignages vidéo — CRUD par témoignage, réservé admin ────────────────
router.post("/testimonials",       protect, authorize("admin"), addTestimonialVideo);
// Ordre d'affichage (glisser-déposer) — déclaré avant les routes /:id.
router.put("/testimonials/order",  protect, authorize("admin"), reorderTestimonialVideos);
router.patch("/testimonials/:id",  protect, authorize("admin"), updateTestimonialVideo);
router.delete("/testimonials/:id", protect, authorize("admin"), deleteTestimonialVideo);

export default router;
