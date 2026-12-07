import express from "express";
import { protect, authorize } from "../middleware/auth.middleware.js";
import { verifyRecaptcha } from "../middleware/recaptcha.middleware.js";
import {
  createPfePackRegistration,
  getPfePackRegistrations,
  getPfePackRegistrationById,
  updatePfePackRegistrationStatus,
  schedulePfePackCallback,
} from "../controllers/pfePackRegistration.controller.js";

const router = express.Router();

router.post("/", verifyRecaptcha, createPfePackRegistration);
router.get("/", protect, authorize("admin"), getPfePackRegistrations);
router.get("/:id", protect, authorize("admin"), getPfePackRegistrationById);
router.patch("/:id/status", protect, authorize("admin"), updatePfePackRegistrationStatus);
router.patch("/:id/callback", protect, authorize("admin"), schedulePfePackCallback);

export default router;
