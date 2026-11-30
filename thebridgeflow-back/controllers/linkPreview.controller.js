import asyncHandler from "../utils/asyncHandler.js";
import { buildLinkPreviewHtml, loadPreviewImage } from "../services/linkPreview.service.js";

/* ── GET /api/link-preview ────────────────────────────────────────────────────
   Appelé par le nginx du front pour les robots d'aperçu de liens (WhatsApp,
   Facebook, LinkedIn, Telegram…) : l'URL demandée arrive dans l'en-tête
   X-Original-URI (ou ?path= pour un test manuel). Réponse : HTML minimal avec
   le titre, la description et l'image de la page. Public, lecture seule. */
export const getLinkPreview = asyncHandler(async (req, res) => {
  const requested = req.get("x-original-uri") || (typeof req.query.path === "string" ? req.query.path : "/");
  const html = await buildLinkPreviewHtml(requested);
  res.set("Content-Type", "text/html; charset=utf-8");
  res.set("Cache-Control", "public, max-age=600");
  res.send(html);
});

/* ── GET /api/link-preview/image/:kind/:id ────────────────────────────────────
   Image enregistrée en base64 (actualités, projets…) servie comme un vrai
   fichier image : les robots d'aperçu n'acceptent qu'une URL d'image. */
export const getLinkPreviewImage = asyncHandler(async (req, res) => {
  const image = await loadPreviewImage(req.params.kind, req.params.id);
  if (!image) {
    res.status(404).json({ message: "Image introuvable." });
    return;
  }
  res.set("Content-Type", image.contentType);
  res.set("Cache-Control", "public, max-age=86400");
  res.set("Cross-Origin-Resource-Policy", "cross-origin");
  res.send(image.buffer);
});
