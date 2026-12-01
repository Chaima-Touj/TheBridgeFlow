import asyncHandler from "../utils/asyncHandler.js";
import { loadStoredImage } from "../services/storedImage.service.js";
import { etagMatches, storedImageCacheControl } from "../utils/storedImage.js";

/* ── GET /api/images/:kind/:id?v=<version> ────────────────────────────────────
   Image base64 d'un contenu public servie comme un vrai fichier image (voir
   utils/storedImage.js). Version courante demandée → cache d'un an
   (immutable) ; sinon 5 minutes. ETag fort = version ; 304 si inchangée.
   loadImage injectable pour les tests (tests/storedImageRoute.test.js). */
export function createStoredImageHandler(loadImage) {
  return asyncHandler(async (req, res) => {
    const image = await loadImage(req.params.kind, req.params.id);
    if (!image) {
      res.status(404).json({ message: "Image introuvable." });
      return;
    }
    const etag = `"${image.version}"`;
    res.set({
      "Cache-Control": storedImageCacheControl(req.query.v, image.version),
      ETag: etag,
      // helmet() pose same-origin : l'image doit rester affichable depuis le
      // frontend (autre origine en local : 5173 contre 5000).
      "Cross-Origin-Resource-Policy": "cross-origin",
      "X-Content-Type-Options": "nosniff",
    });
    if (etagMatches(req.get("if-none-match"), etag)) {
      res.status(304).end();
      return;
    }
    res.set("Content-Type", image.contentType);
    res.send(image.buffer);
  });
}

export const getStoredImage = createStoredImageHandler(loadStoredImage);
