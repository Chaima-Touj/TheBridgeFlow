import express from "express";
import { getStoredImage } from "../controllers/storedImage.controller.js";

// Images base64 des contenus publics (actualités, cérémonie, témoignages…) :
// public, lecture seule. Limiteur dédié dans server.js (imageLimiter).
const router = express.Router();

router.get("/:kind/:id", getStoredImage);

export default router;
