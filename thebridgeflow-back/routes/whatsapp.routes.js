import express from "express";
import { protect, authorize } from "../middleware/auth.middleware.js";
import {
  getWhatsAppCampaignPreview,
  getWhatsAppDashboard,
} from "../controllers/whatsapp.controller.js";

const router = express.Router();
router.use(protect, authorize("admin"));

router.get("/campaign-preview", getWhatsAppCampaignPreview);
router.get("/dashboard", getWhatsAppDashboard);

export default router;
