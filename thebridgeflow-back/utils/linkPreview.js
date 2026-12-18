/* En-tête SEO de chaque page et document HTML lu par les robots qui
   n'exécutent pas le JavaScript (aperçus de liens WhatsApp/Facebook/LinkedIn…,
   Bingbot, robots des assistants IA). Le nginx du front :
   - inclut l'en-tête (GET /api/link-preview/head) dans index.html pour TOUS les
     visiteurs (SSI) : titre, description, URL canonique, Open Graph, JSON-LD ;
   - transmet aux robots listés la page complète (GET /api/link-preview) :
     même en-tête + le contenu principal de la page, la navigation et le pied
     de page, générés depuis les mêmes données que la page React.
   Ce module : routes, adresses d'images et rendu HTML. Fonctions PURES (aucun
   accès base), testées dans tests/linkPreview.test.js. */
import { extractDriveFileId } from "./driveHelper.js";
import { imageSize } from "./imageSize.js";
import { isStoredImageId, isStoredRasterImage, storedImageUrl } from "./storedImage.js";
import { DEFAULT_HEAD, FORMATION_IMAGE_SIZE, FORMATION_IMAGE_SLUGS, SITE, fr } from "./seoContent.fr.js";
import { escapeHtml, jsonForScript } from "./seoText.js";

const base = (siteUrl) => String(siteUrl || "").replace(/\/+$/, "");

// Adresse publique du site (CLIENT_URL), https://9antra.tn par défaut, sans « / » final.
export const siteUrlFromEnv = (env = process.env) => base(String(env.CLIENT_URL || "https://9antra.tn").trim());

// Adresse absolue d'une page du site (chemin décodé → encodé comme dans un lien).
export function pageUrl(siteUrl, path) {
  let encoded;
  try { encoded = encodeURI(String(path || "/")); } catch { encoded = "/"; }
  return `${base(siteUrl)}${encoded}`;
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/* Chemin seul (sans ?query ni #fragment), décodé, slashs multiples réduits,
   sans slash final (sauf « / »). Accepte aussi une URL complète. */
export function cleanPath(raw) {
  let text = String(raw ?? "").trim();
  if (/^https?:\/\//i.test(text)) {
    try { text = new URL(text).pathname; } catch { text = "/"; }
  }
  text = text.split(/[?#]/)[0] || "/";
  text = safeDecode(text).replace(/\/{2,}/g, "/");
  if (!text.startsWith("/")) text = `/${text}`;
  if (text.length > 1) text = text.replace(/\/+$/, "") || "/";
  return text.slice(0, 300);
}

/* ── Routes de l'application (thebridgeflow-front/src/App.jsx) ───────────────
   React Router ignore la casse des segments fixes ; un paramètre (slug, id)
   est gardé tel quel. Même liste que la carte $spa_route du nginx. */

// Pages publiques sans paramètre.
export const STATIC_ROUTES = Object.freeze({
  "/": "home",
  "/formations": "formations",
  "/pack-pfe": "pfePack",
  "/summer-camp": "summerCamp",
  "/offers": "offers",
  "/events": "events",
  "/opendoor": "openDoorRegistration",
  "/hackathon": "hackathonRegister",
  "/hackathon/register": "hackathonRegister",
  "/blog": "blog",
  "/tarifs": "pricing",
  "/about": "about",
  "/contact": "contact",
  "/testimonials": "testimonials",
  "/guides": "guides",
  "/aide": "help",
  "/mentions-legales": "legalNotice",
  "/confidentialite": "privacy",
  "/cgu": "terms",
  "/ceremonie": "ceremony",
  "/ceremonie/archives": "ceremonyArchives",
  "/presentations-pfe": "presentations",
  "/rapports-stage-pfe": "reports",
});

// Redirections de l'application (<Navigate>) : même page que la cible.
const ALIASES = Object.freeze({ "/conditions": "/cgu", "/faq": "/", "/offres": "/offers" });

// Pages de compte ou de prévisualisation : jamais indexées.
const PRIVATE_STATIC = Object.freeze({
  "/login": "login",
  "/register": "register",
  "/forgot-password": "forgotPassword",
  "/verify-email": "verifyEmail",
  "/preview/event-feedback": "eventFeedbackPreview",
});

/* Pages à paramètre. `private` : page de compte ou espace connecté (jamais
   indexée) ; `template` : jeton ou e-mail dans l'adresse, jamais recopié
   (data-path = modèle, aucune mise en cache). */
const DETAIL_ROUTES = [
  { kind: "formation", pattern: /^\/formations\/([^/]+)$/i },
  { kind: "offer", pattern: /^\/offers\/([^/]+)$/i },
  { kind: "eventSession", pattern: /^\/events\/[^/]+\/session$/i, private: true },
  { kind: "event", pattern: /^\/events\/([^/]+)$/i },
  { kind: "news", pattern: /^\/blog\/([^/]+)$/i },
  { kind: "ceremonyEdition", pattern: /^\/ceremonie\/archives\/([^/]+)$/i },
  { kind: "ceremonyProject", pattern: /^\/ceremonie\/([^/]+)$/i },
  { kind: "presentation", pattern: /^\/presentations-pfe\/([^/]+)$/i },
  { kind: "report", pattern: /^\/rapports-stage-pfe\/([^/]+)$/i },
  { kind: "resetPassword", pattern: /^\/reset-password\/[^/]+$/i, private: true, template: "/reset-password/:token" },
  { kind: "verifyEmail", pattern: /^\/verify-email\/[^/]+$/i, private: true, template: "/verify-email/:email" },
  { kind: "unsubscribe", pattern: /^\/newsletter\/unsubscribe\/[^/]+$/i, private: true, template: "/newsletter/unsubscribe/:token" },
  { kind: "dashboard", pattern: /^\/dashboard\/(?:student|admin)(?:\/.*)?$/i, private: true },
];

/* Route d'un chemin (toujours avec `path`, le chemin nettoyé) :
   { kind: "default" }                    /index.html (précache du service worker)
   { kind: <page>, staticPath, alias? }   page publique sans paramètre
   { kind: <détail>, param }              formation, offre, événement…
   { kind: <privée>, private, template? } compte, tableau de bord (noindex)
   { kind: "notFound" }                   adresse inconnue (404 côté nginx) */
export function matchSeoRoute(rawPath) {
  const path = cleanPath(rawPath);
  const lower = path.toLowerCase();
  if (lower === "/index.html") return { kind: "default", path };
  const target = ALIASES[lower];
  if (target) return { kind: STATIC_ROUTES[target], staticPath: target, alias: true, path };
  if (STATIC_ROUTES[lower]) return { kind: STATIC_ROUTES[lower], staticPath: lower, path };
  if (PRIVATE_STATIC[lower]) return { kind: PRIVATE_STATIC[lower], private: true, path };
  for (const route of DETAIL_ROUTES) {
    const match = route.pattern.exec(path);
    if (!match) continue;
    if (route.template) return { kind: route.kind, private: true, template: route.template, path: route.template };
    if (route.private) return { kind: route.kind, private: true, path };
    return { kind: route.kind, param: match[1], path };
  }
  return { kind: "notFound", path };
}

const DATA_IMAGE = /^data:(image\/(?:png|jpe?g|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i;

// Image base64 enregistrée en base → { contentType, buffer } (null sinon).
export function decodeDataImage(value) {
  const match = DATA_IMAGE.exec(String(value ?? ""));
  if (!match) return null;
  const buffer = Buffer.from(match[2].replace(/\s+/g, ""), "base64");
  return buffer.length ? { contentType: match[1].toLowerCase().replace("image/jpg", "image/jpeg"), buffer } : null;
}

// Types dont l'image base64 est servie par /api/images (voir utils/storedImage.js).
const STORED_IMAGE_KIND = Object.freeze({ news: "news", ceremony: "ceremony", work: "work" });

/* Image réelle d'un contenu → { url absolue, alt, width?, height? }, ou null :
   - base64 : /api/images/<type>/<id>?v=… (actualités, cérémonie, travaux
     étudiants) ou /api/link-preview/image/<type>/<id> (autres contenus),
     dimensions lues dans l'en-tête de l'image ;
   - lien Google Drive : notre proxy /api/drive-thumbnail/<id> (Drive bloque
     les accès directs depuis l'extérieur) ;
   - chemin du site « /… » : adresse absolue ; adresse https : telle quelle. */
export function contentImage({ siteUrl, value, kind, id, alt = "" }) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) return null;
  const root = base(siteUrl);
  if (isStoredRasterImage(text)) {
    let url = null;
    if (STORED_IMAGE_KIND[kind] && isStoredImageId(id)) url = `${root}${storedImageUrl(STORED_IMAGE_KIND[kind], id, text)}`;
    else if (kind && id) url = `${root}/api/link-preview/image/${kind}/${encodeURIComponent(String(id))}`;
    if (!url) return null;
    const decoded = decodeDataImage(text);
    const size = decoded ? imageSize(decoded.buffer) : null;
    return { url, alt, ...(size || {}) };
  }
  // Tous les formats Drive, y compris « drive.google.com/thumbnail?id=… ».
  if (/drive\.google\.com/i.test(text)) {
    const driveId = extractDriveFileId(text) || /[?&]id=([\w-]{10,})/.exec(text)?.[1] || null;
    return driveId && /^[\w-]+$/.test(driveId) ? { url: `${root}/api/drive-thumbnail/${driveId}`, alt } : null;
  }
  if (/^\/(?![\\/])/.test(text) && !/[\s"'<>]/.test(text)) return { url: pageUrl(root, text), alt };
  if (/^https:\/\/[^\s"'<>]+$/i.test(text)) return { url: text, alt };
  return null;
}

// Illustration d'une formation : public/images/formations/<slug>.webp, sinon son image.
export function formationImage({ siteUrl, formation, alt = "" }) {
  const slug = typeof formation?.slug === "string" ? formation.slug : "";
  if (FORMATION_IMAGE_SLUGS.includes(slug)) {
    return { url: `${base(siteUrl)}/images/formations/${slug}.webp`, alt, ...FORMATION_IMAGE_SIZE };
  }
  return contentImage({ siteUrl, value: formation?.image || formation?.trailerThumbnail, kind: "formation", id: formation?._id, alt });
}

// Image de partage par défaut (1200×630).
export function defaultImage(siteUrl) {
  return {
    url: `${base(siteUrl)}${SITE.ogImage.path}`,
    alt: DEFAULT_HEAD.imageAlt,
    width: SITE.ogImage.width,
    height: SITE.ogImage.height,
    isDefault: true,
  };
}

// <img> du document des robots (dimensions quand elles sont connues).
export function imageTag(image, { loading = "lazy" } = {}) {
  if (!image?.url) return "";
  const size = image.width && image.height ? ` width="${image.width}" height="${image.height}"` : "";
  return `<img src="${escapeHtml(image.url)}" alt="${escapeHtml(image.alt || "")}"${size} loading="${loading}" />`;
}

/* ── En-tête de page (fragment inclus par le nginx dans index.html) ──────────
   Exactement : title, description, canonical (si indexable), robots (si
   noindex), Open Graph, Twitter et un seul bloc JSON-LD. Tout est échappé. */
export function renderHeadHtml(page, { siteUrl } = {}) {
  const canonical = page.robots || !page.canonicalPath ? "" : pageUrl(siteUrl, page.canonicalPath);
  const image = page.image?.url ? page.image : defaultImage(siteUrl);
  const meta = (attr, key, value) => `<meta ${attr}="${key}" content="${escapeHtml(value)}" />`;
  const lines = [
    `<title>${escapeHtml(page.title)}</title>`,
    meta("name", "description", page.description),
  ];
  if (canonical) lines.push(`<link rel="canonical" href="${escapeHtml(canonical)}" />`);
  if (page.robots) lines.push(meta("name", "robots", page.robots));
  lines.push(
    meta("property", "og:type", page.ogType === "article" ? "article" : "website"),
    meta("property", "og:site_name", SITE.name),
    meta("property", "og:locale", "fr_FR"),
    meta("property", "og:title", page.title),
    meta("property", "og:description", page.description),
  );
  if (canonical) lines.push(meta("property", "og:url", canonical));
  lines.push(
    meta("property", "og:image", image.url),
    meta("property", "og:image:alt", image.alt || page.title),
  );
  if (image.isDefault) {
    lines.push(meta("property", "og:image:width", String(image.width)), meta("property", "og:image:height", String(image.height)));
  }
  lines.push(
    meta("name", "twitter:card", "summary_large_image"),
    meta("name", "twitter:title", page.title),
    meta("name", "twitter:description", page.description),
    meta("name", "twitter:image", image.url),
    `<script type="application/ld+json" data-seo-jsonld data-path="${escapeHtml(page.jsonLdPath || "/")}">${jsonForScript(page.jsonLd)}</script>`,
  );
  return `${lines.join("\n")}\n`;
}

/* ── Document complet pour les robots sans JavaScript ───────────────────────
   Même en-tête + navigation du site + contenu principal + pied de page. */
const NAV_ITEMS = [
  ["/", "nav.home"], ["/pack-pfe", "nav.pfePack"], ["/summer-camp", "nav.summerCamp"], ["/offers", "nav.offers"],
  ["/formations", "nav.formations"], ["/events", "nav.events"], ["/tarifs", "nav.pricing"],
  ["/testimonials", "nav.testimonials"], ["/blog", "nav.news"],
];
const FOOTER_COLUMNS = [
  ["landing.footerNav", [["/", "landing.footerHome"], ["/about", "landing.footerAbout"], ["/contact", "landing.footerContact"], ["/tarifs", "landing.footerPricing"]]],
  ["landing.footerResources", [[SITE.faqUrl, "landing.footerFAQ"], ["/blog", "landing.footerNews"], ["/presentations-pfe", "landing.footerPresentations"], ["/rapports-stage-pfe", "landing.footerReports"], ["/guides", "landing.footerGuides"], ["/aide", "landing.footerHelp"]]],
  ["landing.footerLegal", [["/mentions-legales", "landing.footerMentions"], ["/confidentialite", "landing.footerPrivacy"], ["/cgu", "landing.footerCGU"]]],
];

const link = (siteUrl, href, label) => {
  const url = href.startsWith("/") ? `${base(siteUrl)}${href}` : href;
  return `<a href="${escapeHtml(url)}">${escapeHtml(label)}</a>`;
};

export function renderSiteHeader(siteUrl) {
  const logo = imageTag({ url: `${base(siteUrl)}${SITE.logo.path}`, alt: SITE.name, width: SITE.logo.width, height: SITE.logo.height }, { loading: "eager" });
  return `<header>
<a href="${escapeHtml(`${base(siteUrl)}/`)}">${logo} ${escapeHtml(SITE.name)}</a>
<nav aria-label="${escapeHtml(fr("landing.footerNav"))}"><ul>${NAV_ITEMS.map(([href, key]) => `<li>${link(siteUrl, href, fr(key))}</li>`).join("")}</ul></nav>
</header>`;
}

export function renderSiteFooter(siteUrl) {
  const columns = FOOTER_COLUMNS.map(([titleKey, links]) => `<nav aria-label="${escapeHtml(fr(titleKey))}"><h2>${escapeHtml(fr(titleKey))}</h2><ul>${links.map(([href, key]) => `<li>${link(siteUrl, href, fr(key))}</li>`).join("")}</ul></nav>`);
  const contact = [
    ...SITE.locations.map((place) => `<li><a href="${escapeHtml(place.mapUrl)}">${escapeHtml(place.text)}</a></li>`),
    `<li><a href="${escapeHtml(SITE.phoneHref)}">${escapeHtml(SITE.phone)}</a></li>`,
    `<li><a href="mailto:${escapeHtml(SITE.email)}">${escapeHtml(SITE.email)}</a></li>`,
  ];
  return `<footer>
<p>${escapeHtml(fr("landing.footerTagline"))}</p>
<ul>${SITE.socials.map((social) => `<li><a href="${escapeHtml(social.url)}">${escapeHtml(social.name)}</a></li>`).join("")}<li><a href="${escapeHtml(SITE.whatsappUrl)}">WhatsApp</a></li></ul>
${columns.join("\n")}
<section><h2>${escapeHtml(fr("nav.contact"))}</h2><ul>${contact.join("")}</ul></section>
<p>${escapeHtml(SITE.copyright)} ${escapeHtml(fr("landing.copyright"))}.</p>
</footer>`;
}

export function renderDocumentHtml(page, { siteUrl } = {}) {
  const root = base(siteUrl);
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
${renderHeadHtml(page, { siteUrl })}<link rel="icon" type="image/png" href="${escapeHtml(`${root}${SITE.favicon}`)}" />
<link rel="apple-touch-icon" href="${escapeHtml(`${root}${SITE.appleTouchIcon}`)}" />
</head>
<body>
${renderSiteHeader(siteUrl)}
<main id="main-content">
${page.main || ""}
</main>
${renderSiteFooter(siteUrl)}
</body>
</html>
`;
}
