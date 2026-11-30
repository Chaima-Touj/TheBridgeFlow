import express from "express";
import { getLinkPreview, getLinkPreviewImage } from "../controllers/linkPreview.controller.js";

// Aperçu des liens partagés (robots WhatsApp, Facebook, LinkedIn…) : public.
const router = express.Router();

router.get("/", getLinkPreview);
router.get("/image/:kind/:id", getLinkPreviewImage);

export default router;
