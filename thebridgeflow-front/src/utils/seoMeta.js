/* Logique pure des balises SEO (titre, description, URL canonique) : sans
   DOM, testée avec node:test et utilisée par hooks/useDocumentMeta.js. */

// Au-delà, Google coupe la description dans ses résultats.
export const SEO_DESCRIPTION_MAX = 155;
// Partie variable d'un titre (offre, formation…) : la marque doit rester visible.
export const SEO_TITLE_LABEL_MAX = 60;
// Pages utiles aux visiteurs mais sans intérêt dans les résultats de recherche
// (connexion, 404, désabonnement…) : non indexées, liens toujours suivis.
export const NOINDEX_FOLLOW = "noindex, follow";
// Image de partage par défaut, servie à la racine du site.
export const DEFAULT_OG_IMAGE_PATH = "/og-default.png";

/* Texte brut d'un contenu saisi par l'admin (Markdown des actualités, retours
   à la ligne des descriptions d'événements) : une meta description est une
   seule ligne sans syntaxe. */
export function toPlainText(text) {
  if (text === null || text === undefined) return "";
  return String(text)
    .replace(/<[^>]*>/g, " ")                      // balises HTML
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")       // images : texte alternatif
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")        // liens : texte du lien
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, "") // titres, citations, listes
    .replace(/(\*\*|__|~~|`)/g, "")                 // gras, barré, code
    .replace(/(^|[\s(])\*(\S[^*]*?)\*(?=$|[\s.,;:!?)])/g, "$1$2") // italique *texte*
    .replace(/\s+/g, " ")
    .trim();
}

/* Raccourcit au dernier mot complet avant `max` caractères (« … » compris).
   Coupe en plein mot seulement si le dernier espace est trop loin (mot très
   long, URL), pour ne pas perdre presque tout le texte. */
export function truncateText(text, max = SEO_DESCRIPTION_MAX) {
  const plain = toPlainText(text);
  if (plain.length <= max) return plain;
  const cut = plain.slice(0, max - 1);
  // Le caractère suivant est un espace : `cut` finit déjà sur un mot complet.
  const boundary = /\s/.test(plain[max - 1]) ? cut.length : cut.lastIndexOf(" ");
  const base = boundary >= max * 0.6 ? cut.slice(0, boundary) : cut;
  // Pas de ponctuation ni de demi-emoji (paire UTF-16 coupée) avant « … ».
  return `${base.replace(/[\uD800-\uDBFF]$/, "").replace(/[\s.,;:!?…\-–—|]+$/u, "")}…`;
}

/* Titre d'onglet « libellé — 9antra.tn » : libellé sans point final (ex.
   « Formation introuvable. ») et raccourci s'il est très long. Sans libellé :
   la marque seule. */
export function brandedTitle(label, brand, { separator = " — ", max = SEO_TITLE_LABEL_MAX } = {}) {
  const text = truncateText(label, max).replace(/\.+$/, "").trim();
  if (!text) return brand || "";
  return brand ? `${text}${separator}${brand}` : text;
}

/* URL canonique = origine + chemin, sans paramètres ni ancre (/events et
   /events?period=past sont la même page). La barre finale est retirée, sauf
   pour l'accueil, pour qu'une page n'ait qu'une seule adresse. */
export function canonicalUrl(origin, pathname = "/") {
  const base = String(origin || "").replace(/\/+$/, "");
  let path = String(pathname || "/").split(/[?#]/)[0] || "/";
  if (!path.startsWith("/")) path = `/${path}`;
  if (path.length > 1) path = path.replace(/\/+$/, "") || "/";
  return `${base}${path}`;
}

// og:image / twitter:image doivent être absolues pour les réseaux sociaux.
export function absoluteUrl(origin, url) {
  const value = String(url || "").trim();
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  if (value.startsWith("//")) return `https:${value}`;
  const base = String(origin || "").replace(/\/+$/, "");
  return `${base}${value.startsWith("/") ? "" : "/"}${value}`;
}

// « noindex » ou « none » : la page ne doit pas être indexée.
export function isNoindex(robots) {
  return /(^|[\s,])(noindex|none)($|[\s,])/i.test(String(robots || ""));
}
