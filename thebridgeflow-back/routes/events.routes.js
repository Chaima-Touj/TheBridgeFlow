import express from "express";
import { authorize, protect } from "../middleware/auth.middleware.js";
import { requireStudentPhone } from "../middleware/requireStudentPhone.middleware.js";
import rateLimit from "express-rate-limit";
import { verifyRecaptcha } from "../middleware/recaptcha.middleware.js";
import {
  cancelEventRegistration,
  createEvent,
  deleteEvent,
  getAdminEvents,
  getAdminEventFeedbacks,
  getEventRegistrations,
  getEventWhatsAppRecipients,
  getMyEventFeedback,
  getPublishedEventFeedbacks,
  getEventSessionLink,
  getMyEventRegistrations,
  getPublicEvent,
  getPublicEvents,
  registerForEvent,
  createEventFeedback,
  setEventFeedbackPublication,
  updateEvent,
} from "../controllers/events.controller.js";
import {
  createPublicEventRegistrationRequest,
  createPublicOpenDoorRegistrationRequest,
} from "../controllers/eventParticipationRequests.controller.js";

const router = express.Router();
const publicRegistrationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: { message: "Trop d'inscriptions envoyées. Réessayez dans 15 minutes." },
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV !== "production",
});

router.get("/", getPublicEvents);
router.post("/opendoor/registration-requests", publicRegistrationLimiter, verifyRecaptcha, createPublicOpenDoorRegistrationRequest);
router.get("/my-registrations", protect, authorize("étudiant"), getMyEventRegistrations);
router.get("/feedbacks/admin", protect, authorize("admin"), getAdminEventFeedbacks);
router.patch("/feedbacks/:feedbackId/publication", protect, authorize("admin"), setEventFeedbackPublication);
router.get("/admin", protect, authorize("admin"), getAdminEvents);
router.post("/", protect, authorize("admin"), createEvent);
router.get("/:id/registrations", protect, authorize("admin"), getEventRegistrations);
router.get("/:id/whatsapp-recipients", protect, authorize("admin"), getEventWhatsAppRecipients);
router.post("/:id/registration-requests", publicRegistrationLimiter, verifyRecaptcha, createPublicEventRegistrationRequest);
router.get("/:id/session-link", protect, getEventSessionLink);
router.get("/:id/feedbacks", getPublishedEventFeedbacks);
router.get("/:id/my-feedback", protect, authorize("étudiant"), getMyEventFeedback);
router.post("/:id/feedbacks", protect, authorize("étudiant"), createEventFeedback);
router.post("/:id/registrations", protect, authorize("étudiant"), requireStudentPhone, registerForEvent);
router.delete("/:id/registrations", protect, authorize("étudiant"), cancelEventRegistration);
router.delete("/:id", protect, authorize("admin"), deleteEvent);
router.patch("/:id", protect, authorize("admin"), updateEvent);
router.get("/:id", getPublicEvent);

export default router;
