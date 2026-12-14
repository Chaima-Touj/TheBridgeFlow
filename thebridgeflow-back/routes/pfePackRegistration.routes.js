import express from "express";
import rateLimit from "express-rate-limit";
import { protect, authorize } from "../middleware/auth.middleware.js";
import { verifyRecaptcha } from "../middleware/recaptcha.middleware.js";
import {
  createPfePackRegistration,
  importPfePackRegistrations,
  createAdminPfePackRegistration,
  getPfePackRegistrations,
  getPfePackRegistrationById,
  updateAdminPfePackRegistration,
  updatePfePackRegistrationStatus,
  schedulePfePackCallback,
} from "../controllers/pfePackRegistration.controller.js";

const router = express.Router();

const registrationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
});

export function verifyRegistrationRecaptcha(req, res, next) {
  const { skipAppointment, appointmentAt, appointmentTimeZone } = req.body || {};
  if (skipAppointment === true && appointmentAt === undefined && appointmentTimeZone === undefined) {
    return next();
  }
  return verifyRecaptcha(req, res, next);
}

router.post("/", registrationLimiter, verifyRegistrationRecaptcha, createPfePackRegistration);
router.post("/import", protect, authorize("admin"), importPfePackRegistrations);
router.post("/manual", protect, authorize("admin"), createAdminPfePackRegistration);
router.get("/", protect, authorize("admin", "pfe-staff"), getPfePackRegistrations);
router.patch("/:id/contact", protect, authorize("admin"), updateAdminPfePackRegistration);
router.get("/:id", protect, authorize("admin", "pfe-staff"), getPfePackRegistrationById);
router.patch("/:id/status", protect, authorize("admin", "pfe-staff"), updatePfePackRegistrationStatus);
router.patch("/:id/callback", protect, authorize("admin"), schedulePfePackCallback);

export default router;
