/* Outils de texte du rendu SEO serveur (fonctions PURES, testées dans
   tests/seoText.test.js). toPlainText, truncateText et brandedTitle sont la
   copie exacte de thebridgeflow-front/src/utils/seoMeta.js : le titre et la
   description posés par le serveur doivent être identiques, octet pour octet,
   à ceux que la page React pose ensuite (le test compare les deux versions). */

// Au-delà, Google coupe la description dans ses résultats.
export const SEO_DESCRIPTION_MAX = 155;
// Partie variable d'un titre (offre, formation…) : la marque doit rester visible.
export const SEO_TITLE_LABEL_MAX = 60;
export const NOINDEX_FOLLOW = "noindex, follow";
// Fuseau des dates affichées (événements, actualités) : Tunisie, UTC+1 toute l'année.
export const SITE_TIME_ZONE = "Africa/Tunis";
const TUNIS_OFFSET_MS = 60 * 60 * 1000;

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

export function brandedTitle(label, brand, { separator = " — ", max = SEO_TITLE_LABEL_MAX } = {}) {
  const text = truncateText(label, max).replace(/\.+$/, "").trim();
  if (!text) return brand || "";
  return brand ? `${text}${separator}${brand}` : text;
}

/* Description finale d'une page : useDocumentMeta passe toujours la
   description reçue dans truncateText (même déjà raccourcie par la page). */
export const pageDescription = (text) => truncateText(text);
// Pages qui appellent truncateForSEO elles-mêmes avant useDocumentMeta.
export const truncateForSEO = (text) => truncateText(text);

const HTML_ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

// Texte ou valeur d'attribut HTML.
export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

/* Contenu d'un <script type="application/ld+json"> : JSON dont les caractères
   < > & et les séparateurs de ligne Unicode sont échappés, pour qu'une donnée
   contenant « </script> » ou « <!-- » ne puisse jamais sortir du bloc. */
export function jsonForScript(data) {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

const toDate = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

// Date ISO 8601 complète (UTC) ; "" si absente ou invalide.
export function isoDateTime(value) {
  const date = toDate(value);
  return date ? date.toISOString() : "";
}

// Même instant exprimé à l'heure de Tunis : 2026-10-24T20:00:00+01:00.
export function tunisDateTime(value) {
  const date = toDate(value);
  if (!date) return "";
  return new Date(date.getTime() + TUNIS_OFFSET_MS).toISOString().replace(/\.\d{3}Z$/, "+01:00");
}

// « samedi 24 octobre 2026 » (style « full ») ou « 24 octobre 2026 » (« long »).
export function formatDateFr(value, { dateStyle = "long", timeZone = SITE_TIME_ZONE } = {}) {
  const date = toDate(value);
  if (!date) return "";
  try {
    return new Intl.DateTimeFormat("fr-FR", { dateStyle, timeZone }).format(date);
  } catch {
    return new Intl.DateTimeFormat("fr-FR", { dateStyle, timeZone: SITE_TIME_ZONE }).format(date);
  }
}

// « 20:00 » à l'heure du fuseau de l'événement.
export function formatTimeFr(value, { timeZone = SITE_TIME_ZONE } = {}) {
  const date = toDate(value);
  if (!date) return "";
  try {
    return new Intl.DateTimeFormat("fr-FR", { timeStyle: "short", timeZone }).format(date);
  } catch {
    return new Intl.DateTimeFormat("fr-FR", { timeStyle: "short", timeZone: SITE_TIME_ZONE }).format(date);
  }
}

/* Lien externe ou interne sûr (même règle que src/utils/safeContentUrl.js du
   front) : chemin du site « /… » ou adresse https sans identifiants. */
export function isSafeContentUrl(value) {
  if (typeof value !== "string" || !value.trim()) return false;
  const url = value.trim();
  if (/^\/(?![\\/])/.test(url)) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}
