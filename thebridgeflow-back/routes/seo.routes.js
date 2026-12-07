import express from "express";
import { getLlmsFullTxt, getLlmsTxt } from "../controllers/linkPreview.controller.js";

// llms.txt (llmstxt.org) : servis à https://9antra.tn/llms.txt et
// /llms-full.txt par le nginx du front. Publics, lecture seule.
const router = express.Router();

router.get("/llms.txt", getLlmsTxt);
router.get("/llms-full.txt", getLlmsFullTxt);

export default router;
