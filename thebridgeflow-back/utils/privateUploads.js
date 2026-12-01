import path from "node:path";

// Dossiers de /uploads qui ne doivent jamais être servis en statique :
// documents des étudiants (lus via /api/student-works) et envois incomplets.
const PRIVATE_DIRS = ["private", "tmp-uploads"];

// Vrai si le chemin demandé sous /uploads mène à un dossier privé, une fois
// décodé et normalisé comme le fait express.static (encodage %xx, « ./ »,
// « ../ », barres obliques inverses, casse sous Windows). Un chemin mal encodé
// est refusé aussi.
export function isPrivateUploadPath(requestPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(String(requestPath ?? ""));
  } catch {
    return true;
  }
  const normalized = path.posix.normalize(`/${decoded.replace(/\\/g, "/")}`).toLowerCase();
  const first = normalized.split("/").filter(Boolean)[0] || "";
  return PRIVATE_DIRS.includes(first);
}
