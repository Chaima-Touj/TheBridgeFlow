// Chemins dont un segment est un secret (jeton de réinitialisation, jeton de
// désinscription newsletter) ou une donnée personnelle (email à vérifier).
// Ils ne doivent jamais partir tels quels vers GA4 ni vers le suivi interne
// (/api/track/page-visit) : on remplace le segment par le nom du paramètre.
// Fichier sans React ni Vite : testé directement avec node --test.
const SENSITIVE_ROUTES = [
  { prefix: "/reset-password", placeholder: ":token" },
  { prefix: "/newsletter/unsubscribe", placeholder: ":token" },
  { prefix: "/verify-email", placeholder: ":email" },
];

// Le routeur décode les segments (%2D, %40…) avant de comparer : on fait de
// même pour qu'une URL encodée ne passe pas à travers le masquage.
function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * Masque le segment secret d'un chemin avant de l'envoyer aux statistiques.
 * /reset-password/abc123 -> /reset-password/:token
 * Les autres chemins sont renvoyés tels quels.
 * @param {string} pathname - location.pathname
 * @returns {string}
 */
export function redactTrackedPath(pathname) {
  if (typeof pathname !== "string" || pathname === "") return "/";
  // Même tolérance que le routeur : casse ignorée et slashs multiples.
  const normalized = safeDecode(pathname).replace(/\/{2,}/g, "/").toLowerCase();
  for (const { prefix, placeholder } of SENSITIVE_ROUTES) {
    if (!normalized.startsWith(`${prefix}/`)) continue;
    // Tout ce qui suit le préfixe est masqué, même un segment en trop.
    if (normalized.slice(prefix.length).replace(/\//g, "") !== "") {
      return `${prefix}/${placeholder}`;
    }
  }
  return pathname;
}

/**
 * URL complète envoyée à GA4 (page_location). GA4 construit ses rapports à
 * partir de cette URL et, par défaut, la lit dans document.location : il faut
 * donc la reconstruire avec le chemin masqué. La query string est gardée
 * (paramètres utm des campagnes), le fragment non.
 * @param {string} origin - window.location.origin
 * @param {string} pathname - location.pathname (non masqué)
 * @param {string} [search] - window.location.search
 * @returns {string}
 */
export function trackedPageLocation(origin, pathname, search = "") {
  return `${origin || ""}${redactTrackedPath(pathname)}${search || ""}`;
}
