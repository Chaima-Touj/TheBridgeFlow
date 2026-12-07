/* Logique des balises SEO (titre, description, URL canonique, en-tête servi
   par le serveur) : sans DOM global (document passé en paramètre), testée
   avec node:test et utilisée par hooks/useDocumentMeta.js. */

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

/* ── En-tête servi par le serveur ────────────────────────────────────────────
   En production, nginx insère dans index.html (SSI) l'en-tête de la page
   demandée, calculé par le backend : titre, description, canonique, robots,
   Open Graph et un JSON-LD marqué data-seo-jsonld + data-path (chemin pour
   lequel il a été calculé). Backend indisponible (ou développement) : bloc
   « seo_default » d'index.html, c'est-à-dire SITE_DEFAULT_HEAD ci-dessous.
   Le JavaScript réutilise ces balises (jamais de doublon) et ne garde les
   valeurs du serveur que pour l'adresse où elles ont été calculées.
   Fonctions avec le document en paramètre : testées sans navigateur. */

// Balises gérées page par page : [élément, attribut, valeur de l'attribut].
// og:site_name et og:locale sont communs au site : jamais modifiés ici.
export const HEAD_TAGS = Object.freeze({
  description:        ["meta", "name", "description"],
  ogType:             ["meta", "property", "og:type"],
  ogTitle:            ["meta", "property", "og:title"],
  ogDescription:      ["meta", "property", "og:description"],
  ogUrl:              ["meta", "property", "og:url"],
  ogImage:            ["meta", "property", "og:image"],
  ogImageAlt:         ["meta", "property", "og:image:alt"],
  ogImageWidth:       ["meta", "property", "og:image:width"],
  ogImageHeight:      ["meta", "property", "og:image:height"],
  twitterCard:        ["meta", "name", "twitter:card"],
  twitterTitle:       ["meta", "name", "twitter:title"],
  twitterDescription: ["meta", "name", "twitter:description"],
  twitterImage:       ["meta", "name", "twitter:image"],
  robots:             ["meta", "name", "robots"],
  canonical:          ["link", "rel", "canonical"],
});

const SITE_TITLE = "9antra.tn | Formations, Stages et Encadrement PFE";
const SITE_DESCRIPTION = "9antra.tn : formations pratiques, offres de stage et de PFE, et accompagnement personnalisé pour réussir votre projet de fin d’études.";
const SITE_IMAGE = "https://9antra.tn/og-default.png";

/* Valeurs du bloc « seo_default » d'index.html (seoMeta.test.js vérifie
   qu'elles sont identiques) : base des pages quand l'en-tête du serveur ne
   correspond pas à l'adresse affichée. null = balise absente. */
export const SITE_DEFAULT_HEAD = Object.freeze({
  title: SITE_TITLE,
  tags: Object.freeze({
    description: SITE_DESCRIPTION,
    ogType: "website",
    ogTitle: SITE_TITLE,
    ogDescription: SITE_DESCRIPTION,
    ogUrl: null,
    ogImage: SITE_IMAGE,
    ogImageAlt: "Logo The Bridge et 9antra.tn : formations, stages et encadrement PFE",
    ogImageWidth: "1200",
    ogImageHeight: "630",
    twitterCard: "summary_large_image",
    twitterTitle: SITE_TITLE,
    twitterDescription: SITE_DESCRIPTION,
    twitterImage: SITE_IMAGE,
    robots: null,
    canonical: null,
  }),
});

// JSON-LD de la page envoyé par le serveur (celui du bloc par défaut, commun
// à tout le site, n'a pas ces attributs et n'est jamais retiré).
export const SERVER_JSONLD_SELECTOR = "script[data-seo-jsonld][data-path]";

/* Chemin comparable au data-path du serveur : même nettoyage que le backend
   (cleanPath, utils/linkPreview.js) — sans paramètres ni ancre, décodé,
   slashs multiples réduits, sans slash final, 300 caractères au plus — et
   sans casse (React Router ignore la casse des routes). */
export function seoPathKey(pathname) {
  let path = String(pathname ?? "").trim().split(/[?#]/)[0] || "/";
  try {
    path = decodeURIComponent(path);
  } catch {
    // Encodage invalide : chemin gardé tel quel (comme le backend).
  }
  path = path.replace(/\/{2,}/g, "/");
  if (!path.startsWith("/")) path = `/${path}`;
  if (path.length > 1) path = path.replace(/\/+$/, "") || "/";
  return path.slice(0, 300).toLowerCase();
}

function tagSelector([tag, attr, key]) {
  return `${tag}[${attr}="${key}"]`;
}

function tagValueAttr([tag]) {
  return tag === "link" ? "href" : "content";
}

export function readHeadTag(doc, spec) {
  const el = doc.head.querySelector(tagSelector(spec));
  return el ? el.getAttribute(tagValueAttr(spec)) : null;
}

/* Met à jour la balise existante (celle du serveur ou d'index.html), la crée
   seulement si elle manque et retire les éventuels doublons ; `null` la
   retire. */
export function writeHeadTag(doc, spec, value) {
  let [el, ...duplicates] = doc.head.querySelectorAll(tagSelector(spec));
  for (const extra of duplicates) extra.remove();
  if (value === null || value === undefined) {
    el?.remove();
    return;
  }
  if (!el) {
    el = doc.createElement(spec[0]);
    el.setAttribute(spec[1], spec[2]);
    doc.head.appendChild(el);
  }
  if (el.getAttribute(tagValueAttr(spec)) !== value) el.setAttribute(tagValueAttr(spec), value);
}

// Titre + balises gérées, tels qu'ils sont dans le document.
export function readHead(doc) {
  const tags = {};
  for (const [name, spec] of Object.entries(HEAD_TAGS)) tags[name] = readHeadTag(doc, spec);
  return { title: doc.title, tags };
}

export function writeHead(doc, head) {
  if (doc.title !== head.title) doc.title = head.title;
  for (const [name, spec] of Object.entries(HEAD_TAGS)) writeHeadTag(doc, spec, head.tags[name] ?? null);
}

// Chemin (data-path) pour lequel le serveur a calculé l'en-tête, sinon null
// (bloc par défaut : backend indisponible, développement).
export function servedHeadPath(doc) {
  const script = doc.head.querySelector(SERVER_JSONLD_SELECTOR);
  return script ? seoPathKey(script.getAttribute("data-path")) : null;
}

/* Garde le JSON-LD du serveur tant que l'adresse affichée est celle pour
   laquelle il a été calculé ; le retire sinon (après une navigation dans
   l'application, il décrirait la page précédente). true = le JSON-LD du
   serveur correspond encore à l'adresse affichée. */
export function syncServerJsonLd(doc, pathname) {
  const key = seoPathKey(pathname);
  let current = false;
  for (const script of [...doc.head.querySelectorAll(SERVER_JSONLD_SELECTOR)]) {
    if (seoPathKey(script.getAttribute("data-path")) === key) current = true;
    else script.remove();
  }
  return current;
}

/* En-tête voulu pour une page : `base` (en-tête du serveur pour cette
   adresse, sinon SITE_DEFAULT_HEAD) complété par les valeurs de la page.
   Valeur de page absente (donnée pas encore chargée) : celle de la base.
   - noindex (page ou serveur) : ni canonique ni og:url ;
   - URL canonique du serveur gardée telle quelle (Google demande de ne pas
     la modifier en JavaScript), sauf canonicalPath explicite de la page ;
   - image de la page : remplace celle de la base (dimensions inconnues). */
export function buildPageHead(base, page = {}, { origin = "", pathname = "/", fromServer = false } = {}) {
  const { title, description, image, robots, canonicalPath } = page;
  const tags = { ...base.tags, twitterCard: "summary_large_image" };
  if (title) {
    tags.ogTitle = title;
    tags.twitterTitle = title;
  }
  const text = truncateText(description);
  if (text) {
    tags.description = text;
    tags.ogDescription = text;
    tags.twitterDescription = text;
  }
  if (image) {
    const url = absoluteUrl(origin, image);
    tags.ogImage = url;
    tags.twitterImage = url;
    tags.ogImageAlt = title || null;
    tags.ogImageWidth = null;
    tags.ogImageHeight = null;
  }
  if (robots) tags.robots = robots;
  if (isNoindex(tags.robots)) {
    tags.canonical = null;
    tags.ogUrl = null;
  } else {
    const url = !canonicalPath && fromServer && base.tags.canonical
      ? base.tags.canonical
      : canonicalUrl(origin, canonicalPath || pathname);
    tags.canonical = url;
    tags.ogUrl = url;
  }
  return { title: title || base.title, tags };
}

/* En-tête d'un document au fil des pages (une instance par document).
   L'en-tête servi est lu une seule fois, avant toute modification : il sert
   de base tant que l'adresse affichée est celle pour laquelle le serveur
   l'a calculé (son JSON-LD est alors toujours présent). */
export function createHeadManager(doc) {
  let served = null;
  const baseFor = (pathname) => {
    served ??= { path: servedHeadPath(doc), head: readHead(doc) };
    const fromServer = syncServerJsonLd(doc, pathname) && served.path === seoPathKey(pathname);
    return { base: fromServer ? served.head : SITE_DEFAULT_HEAD, fromServer };
  };
  return {
    // Page affichée : en-tête complet (titre et toutes les balises gérées).
    apply(page, { origin = "", pathname = "/" } = {}) {
      const { base, fromServer } = baseFor(pathname);
      writeHead(doc, buildPageHead(base, page, { origin, pathname, fromServer }));
    },
    // Page quittée : valeurs de base de l'adresse courante (rien ne reste de
    // la page précédente : titre, noindex, canonique…).
    restore({ pathname = "/" } = {}) {
      writeHead(doc, baseFor(pathname).base);
    },
  };
}
