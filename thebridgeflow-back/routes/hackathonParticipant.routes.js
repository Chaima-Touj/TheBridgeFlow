import express from "express";
import rateLimit from "express-rate-limit";
import { authorize, protect } from "../middleware/auth.middleware.js";
import {
  createHackathonParticipant,
  getHackathonParticipants,
  submitHackathonParticipant,
} from "../controllers/hackathonParticipant.controller.js";

const router = express.Router();
const submissionLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
});

router.post("/", submissionLimiter, submitHackathonParticipant);
router.get("/", protect, authorize("admin"), getHackathonParticipants);
router.post("/admin", protect, authorize("admin"), createHackathonParticipant);

export default router;
