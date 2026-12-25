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
import {
  getWhatsAppConversation,
  getWhatsAppConversationMessages,
  getWhatsAppUnreadCount,
  linkWhatsAppConversation,
  listWhatsAppConversations,
  listWhatsAppTemplates,
  markWhatsAppConversationRead,
  searchWhatsAppStudents,
  sendWhatsAppConversationMessage,
  sendWhatsAppConversationTemplate,
  unlinkWhatsAppConversation,
} from "../controllers/whatsappInbox.controller.js";

const router = express.Router();
router.use(protect, authorize("admin"));

router.get("/campaign-preview", getWhatsAppCampaignPreview);
router.get("/dashboard", getWhatsAppDashboard);
router.post("/resume", resumeWhatsAppCampaigns);
router.get("/campaigns/:newsId/messages", getWhatsAppCampaignMessages);
router.post("/campaigns/:newsId/retry-failed", retryFailedWhatsAppCampaign);
router.get("/students/:id/consent", getWhatsAppStudentConsent);
router.post("/students/:id/resubscribe", resubscribeWhatsAppStudent);

// Messagerie (« Conversations »).
router.get("/conversations", listWhatsAppConversations);
router.get("/unread-count", getWhatsAppUnreadCount);
router.get("/templates", listWhatsAppTemplates);
router.get("/students", searchWhatsAppStudents);
router.get("/conversations/:phone", getWhatsAppConversation);
router.get("/conversations/:phone/messages", getWhatsAppConversationMessages);
router.post("/conversations/:phone/messages", sendWhatsAppConversationMessage);
router.post("/conversations/:phone/template", sendWhatsAppConversationTemplate);
router.post("/conversations/:phone/read", markWhatsAppConversationRead);
router.post("/conversations/:phone/link", linkWhatsAppConversation);
router.delete("/conversations/:phone/link", unlinkWhatsAppConversation);

export default router;
