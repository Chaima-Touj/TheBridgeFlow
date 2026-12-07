import express from "express";
import { getLinkPreview, getLinkPreviewHead, getLinkPreviewImage } from "../controllers/linkPreview.controller.js";

// Rendu SEO serveur, appelé par le nginx du front : en-tête de chaque page
// (SSI, tous les visiteurs) et document complet des robots sans JavaScript.
const router = express.Router();

router.get("/", getLinkPreview);
router.get("/head", getLinkPreviewHead);
router.get("/image/:kind/:id", getLinkPreviewImage);

export default router;
