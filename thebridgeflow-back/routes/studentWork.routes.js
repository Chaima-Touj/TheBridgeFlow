import express from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { protect, authorize } from "../middleware/auth.middleware.js";
import {
  createStudentWork, deleteStudentWork, downloadStudentWorkFile, extractStudentWorkFields, getStudentWork,
  getStudentWorkFile, listAdminStudentWorks, listStudentWorkDownloads,
  listStudentWorks, reorderStudentWorks, requestStudentWorkDownload, updateStudentWork,
} from "../controllers/studentWork.controller.js";

const router = express.Router();
const fileLimiter = rateLimit({ windowMs: 5 * 60 * 1000, max: 1200, standardHeaders: true, legacyHeaders: false });
const downloadLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 30, // Par compte (route protégée) ; adresse IP normalisée (IPv6 /56) en repli.
  keyGenerator: (req) => (req.user?._id ? `user:${req.user._id}` : ipKeyGenerator(req.ip)), standardHeaders: true, legacyHeaders: false });
const tokenDownloadLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false });

// Lecture automatique d'un PDF (appel à l'IA) : limitée par compte admin.
const extractLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, max: 40, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => (req.user?._id ? `user:${req.user._id}` : ipKeyGenerator(req.ip)),
  message: { message: "Trop de lectures automatiques : réessayez dans une heure ou remplissez les champs à la main." },
});

router.get("/", listStudentWorks);
router.post("/extract", protect, authorize("admin"), extractLimiter, extractStudentWorkFields);
router.get("/admin/downloads", protect, authorize("admin"), listStudentWorkDownloads);
router.get("/admin", protect, authorize("admin"), listAdminStudentWorks);
router.put("/order", protect, authorize("admin"), reorderStudentWorks);
router.post("/:id/download", protect, downloadLimiter, requestStudentWorkDownload);
router.get("/:id/download-file", tokenDownloadLimiter, downloadStudentWorkFile);
router.get("/:id/file", fileLimiter, getStudentWorkFile);
router.get("/:id", getStudentWork);
router.post("/", protect, authorize("admin"), createStudentWork);
router.patch("/:id", protect, authorize("admin"), updateStudentWork);
router.delete("/:id", protect, authorize("admin"), deleteStudentWork);

export default router;
