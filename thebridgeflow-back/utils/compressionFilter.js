/* Réponses jamais compressées (fonction PURE, testée dans
   tests/compressionFilter.test.js). Le lecteur <video> lit par plages
   d'octets (Range / 206) : une réponse compressée fausserait ces plages
   (lecture et avance rapide cassées). */

export const NEVER_COMPRESSED_PATHS = Object.freeze(["/api/drive-video", "/uploads/testimonials"]);

// originalUrl et non req.path : dans un routeur monté (app.use("/api/drive-video", …)),
// req.path ne contient plus le préfixe au moment où les en-têtes partent.
export function shouldSkipCompression(req, res) {
  const contentType = String(res?.getHeader?.("Content-Type") || "");
  if (/^video\//i.test(contentType)) return true;
  if (req?.headers?.range) return true;
  const requestPath = String(req?.originalUrl || req?.url || "").split("?")[0];
  return NEVER_COMPRESSED_PATHS.some((prefix) => requestPath === prefix || requestPath.startsWith(`${prefix}/`));
}
