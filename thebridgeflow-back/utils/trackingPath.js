/* Suivi interne des visites (POST /api/track/*) : validation et masquage des
   secrets présents dans les URL. Fonctions PURES, testées dans
   tests/trackingPath.test.js. */

// Limite commune aux champs enregistrés (chemin, identifiant et titre de vidéo).
export const TRACK_FIELD_MAX_LENGTH = 200;

// Chemins qui contiennent un jeton ou une adresse email : seule la forme de la
// route est conservée dans les statistiques (un lien de réinitialisation ou de
// désinscription reste sinon lisible par tout admin, et l'email de la page de
// vérification est une donnée personnelle). Insensible à la casse comme le
// routeur du front ; partagé avec le nettoyage des anciennes visites.
export const TRACKED_PATH_REDACTIONS = Object.freeze([
  { pattern: /^\/reset-password\/[\s\S]+/i, replacement: "/reset-password/:token" },
  { pattern: /^\/newsletter\/unsubscribe\/[\s\S]+/i, replacement: "/newsletter/unsubscribe/:token" },
  { pattern: /^\/verify-email\/[\s\S]+/i, replacement: "/verify-email/:email" },
]);

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/* Même tolérance que le routeur du front (et que src/utils/trackedPath.js) :
   segments décodés (%2D, %40…) et slashs multiples réduits avant le test, pour
   qu'un ancien client qui envoie « //reset-password/… » ou une URL encodée ne
   fasse pas enregistrer le jeton. */
export function redactTrackedPath(path) {
  const text = String(path ?? "");
  const normalized = safeDecode(text).replace(/\/{2,}/g, "/");
  const rule = TRACKED_PATH_REDACTIONS.find(({ pattern }) => pattern.test(normalized));
  return rule ? rule.replacement : text;
}

// Chemin de page accepté : texte commençant par « / », 200 caractères max.
export function isValidTrackedPath(value) {
  return typeof value === "string" && value.startsWith("/") && value.length <= TRACK_FIELD_MAX_LENGTH;
}

// Identifiant / titre de vidéo : texte non vide de 200 caractères max.
export function isValidTrackLabel(value) {
  return typeof value === "string" && value.length > 0 && value.length <= TRACK_FIELD_MAX_LENGTH;
}
