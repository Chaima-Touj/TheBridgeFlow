import express from "express";
import { protect, authorize } from "../middleware/auth.middleware.js";
import {
  getWhatsAppCampaignMessages,
  getWhatsAppCampaignPreview,
  getWhatsAppDashboard,
  getWhatsAppStudentConsent,
  resubscribeWhatsAppStudent,
  resumeWhatsAppCampaigns,
  retryFailedWhatsAppCampaign,
} from "../controllers/whatsapp.controller.js";

const router = express.Router();
router.use(protect, authorize("admin"));

router.get("/campaign-preview", getWhatsAppCampaignPreview);
router.get("/dashboard", getWhatsAppDashboard);
router.post("/resume", resumeWhatsAppCampaigns);
router.get("/campaigns/:newsId/messages", getWhatsAppCampaignMessages);
router.post("/campaigns/:newsId/retry-failed", retryFailedWhatsAppCampaign);
router.get("/students/:id/consent", getWhatsAppStudentConsent);
router.post("/students/:id/resubscribe", resubscribeWhatsAppStudent);

export default router;
