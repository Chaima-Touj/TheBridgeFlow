/* Aperçu des liens partagés (WhatsApp, Messenger, LinkedIn, Telegram…).
   Ces robots n'exécutent pas le JavaScript : ils ne voient que le HTML brut,
   identique pour toutes les pages de l'application React. Le nginx du front
   leur transmet donc la page demandée et ce module produit un HTML minimal
   avec le titre, la description et l'image propres à cette page.
   Fonctions PURES (aucun accès base), testées dans tests/linkPreview.test.js. */
import { extractDriveFileId } from "./driveHelper.js";

export const SITE_NAME = "9antra.tn";
export const DEFAULT_IMAGE_PATH = "/og-default.png";
export const DEFAULT_IMAGE_ALT = "9antra.tn — Formations, stages et encadrement PFE";

// Mêmes textes que les balises posées par l'application (src/i18n/locales/fr.json).
const HOME = {
  title: "9antra.tn | Formations, Stages et Encadrement PFE",
  description: "Formations pratiques, offres de stage et de PFE en Tunisie et accompagnement personnalisé : 9antra.tn vous aide à développer vos compétences.",
};

export const STATIC_PAGES = Object.freeze({
  "/": HOME,
  "/formations": {
    title: "Développez vos compétences avec nos formations | 9antra.tn",
    description: "Découvrez nos formations en Tunisie et développez des compétences pratiques adaptées au marché. Choisissez votre parcours et préparez votre avenir.",
  },
  "/offers": {
    title: "Trouvez votre offre de stage en Tunisie | 9antra.tn",
    description: "Découvrez les offres de stage en Tunisie sur 9antra.tn et trouvez une opportunité adaptée à votre profil. Consultez les annonces et postulez.",
  },
  "/events": {
    title: "Événements — 9antra.tn",
    description: "Découvrez les événements de la communauté 9antra.tn : ateliers, sessions en ligne et rencontres. Consultez le programme et inscrivez-vous en ligne.",
  },
  "/blog": {
    title: "Actualités 9antra.tn — Nos dernières nouvelles",
    description: "Suivez les actualités de 9antra.tn : annonces, nouvelles formations, événements et temps forts de la communauté étudiante, publiés par notre équipe.",
  },
  "/pack-pfe": {
    title: "Pack PFE : accompagnement de projet de fin d'études | 9antra.tn",
    description: "Pack PFE 9antra.tn : un accompagnement adapté à ton sujet et à tes technologies pour structurer ton projet de fin d'études et préparer ta soutenance.",
  },
  "/summer-camp": {
    title: "Summer Camp : ton stage d'été accompagné | 9antra.tn",
    description: "Summer Camp 9antra.tn : profite de l’été pour te former, pratiquer et développer tes compétences techniques avec un accompagnement adapté à tes objectifs.",
  },
  "/about": {
    title: "Votre partenaire pour construire votre parcours professionnel — 9antra.tn",
    description: "Découvrez 9antra.tn : formations pratiques, offres de stage et accompagnement PFE pour aider les étudiants à construire leur parcours professionnel.",
  },
  "/contact": {
    title: "Parlons de votre projet — 9antra.tn",
    description: "Une question sur une formation, un stage ou le Pack PFE ? Contactez l'équipe 9antra.tn par formulaire, e-mail ou téléphone, à Tunis ou à Sousse.",
  },
  "/testimonials": {
    title: "Témoignages — 9antra.tn",
    description: "Vidéos et retours d'étudiants passés par 9antra.tn : formations, Summer Camp et Pack PFE racontés par celles et ceux qui les ont suivis.",
  },
  "/ceremonie": {
    title: "Projets étudiants : votez pour vos favoris | 9antra.tn",
    description: "Découvrez les projets des étudiants et votez pour vos 3 favoris lors de la cérémonie 9antra.tn. Soutenez les projets qui vous inspirent.",
  },
  "/tarifs": {
    title: "Tarifs — 9antra.tn",
    description: "Découvrez nos formules de formation : présentiel, en ligne ou accès aux enregistrements. Choisissez celle qui vous correspond.",
  },
  "/guides": {
    title: "Guides & tutoriels — 9antra.tn",
    description: "Des guides pratiques pour bien démarrer sur 9antra.tn : créer son compte, postuler à une offre, suivre une formation.",
  },
  "/aide": {
    title: "Aide & FAQ — 9antra.tn",
    description: "Besoin d'aide ? Retrouvez les réponses aux questions fréquentes sur 9antra.tn ou contactez notre équipe.",
  },
  "/mentions-legales": {
    title: "Mentions légales — 9antra.tn",
    description: "Mentions légales de 9antra.tn : éditeur de la plateforme, coordonnées, hébergement, propriété intellectuelle et moyens de contacter notre équipe.",
  },
  "/confidentialite": {
    title: "Politique de confidentialité — 9antra.tn",
    description: "Politique de confidentialité de 9antra.tn : données personnelles collectées, cookies, utilisation de vos informations et mesures prises pour les protéger.",
  },
  "/cgu": {
    title: "Conditions générales d'utilisation — 9antra.tn",
    description: "Conditions générales d'utilisation de 9antra.tn : règles d'usage de la plateforme, comptes utilisateurs, liens externes et fin de l'accès au service.",
  },
});

// Pages de détail : type de contenu + paramètre (slug ou identifiant).
const DETAIL_ROUTES = [
  { kind: "formation", pattern: /^\/formations\/([^/]+)$/i },
  { kind: "offer", pattern: /^\/offers\/([^/]+)$/i },
  { kind: "event", pattern: /^\/events\/([^/]+)$/i },
  { kind: "news", pattern: /^\/blog\/([^/]+)$/i },
  { kind: "ceremony", pattern: /^\/ceremonie\/([^/]+)$/i },
];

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

// { kind: "static", path } | { kind: "formation", param } | … | { kind: "none" }
export function matchPreviewRoute(path) {
  const clean = cleanPath(path);
  const staticKey = Object.keys(STATIC_PAGES).find((key) => key.toLowerCase() === clean.toLowerCase());
  if (staticKey) return { kind: "static", path: staticKey };
  if (/^\/ceremonie\/archives$/i.test(clean)) return { kind: "static", path: "/ceremonie" };
  if (/^\/conditions$/i.test(clean)) return { kind: "static", path: "/cgu" };
  for (const { kind, pattern } of DETAIL_ROUTES) {
    const match = pattern.exec(clean);
    if (match) return { kind, param: match[1] };
  }
  return { kind: "none" };
}

/* Texte brut court pour une description : Markdown / HTML retirés, espaces
   réduits, coupé sur un mot (≤ max caractères, « … » compris). */
export function previewText(value, max = 160) {
  const text = String(value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    // Emphase Markdown retirée sans espace ajouté (« **Docker**, » → « Docker, »).
    .replace(/\*\*|__|~~|[*`]/g, "")
    .replace(/(^|\s)[#>|]+/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.–—-]+$/, "")}…`;
}

const DATA_IMAGE = /^data:(image\/(?:png|jpe?g|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i;

// Image base64 enregistrée en base → { contentType, buffer } (null sinon).
export function decodeDataImage(value) {
  const match = DATA_IMAGE.exec(String(value ?? ""));
  if (!match) return null;
  const buffer = Buffer.from(match[2].replace(/\s+/g, ""), "base64");
  return buffer.length ? { contentType: match[1].toLowerCase().replace("image/jpg", "image/jpeg"), buffer } : null;
}

/* Adresse absolue d'image lisible par les robots, depuis la valeur stockée :
   base64 → servie par /api/link-preview/image/<type>/<id> ; lien Google
   Drive → notre proxy /api/drive-thumbnail/<id> (Drive bloque les accès
   directs depuis l'extérieur) ; chemin du site → URL absolue ; sinon image
   de partage par défaut. */
export function previewImageUrl({ siteUrl, image, kind, id }) {
  const base = String(siteUrl || "").replace(/\/+$/, "");
  const value = String(image ?? "").trim();
  if (value && DATA_IMAGE.test(value) && kind && id) return `${base}/api/link-preview/image/${kind}/${encodeURIComponent(String(id))}`;
  // Tous les formats Drive, y compris « drive.google.com/thumbnail?id=… »
  // (miniatures des formations), que extractDriveFileId ne reconnaît pas.
  const driveId = value && /drive\.google\.com/i.test(value)
    ? extractDriveFileId(value) || /[?&]id=([\w-]{10,})/.exec(value)?.[1] || null
    : null;
  if (driveId) return `${base}/api/drive-thumbnail/${encodeURIComponent(driveId)}`;
  if (value.startsWith("/") && !value.startsWith("//")) return `${base}${value}`;
  if (/^https:\/\//i.test(value)) return value;
  return `${base}${DEFAULT_IMAGE_PATH}`;
}

const escapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

/* HTML lu par les robots d'aperçu : uniquement l'en-tête utile (titre,
   description, URL canonique, Open Graph, Twitter) et un court contenu. */
export function renderPreviewHtml({ siteUrl, path, title, description, image, imageAlt, type = "website" }) {
  const base = String(siteUrl || "").replace(/\/+$/, "");
  const url = `${base}${cleanPath(path)}`;
  const safe = {
    title: escapeHtml(title || HOME.title),
    description: escapeHtml(description || HOME.description),
    url: escapeHtml(url),
    image: escapeHtml(image || `${base}${DEFAULT_IMAGE_PATH}`),
    imageAlt: escapeHtml(imageAlt || title || DEFAULT_IMAGE_ALT),
  };
  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${safe.title}</title>
<meta name="description" content="${safe.description}" />
<link rel="canonical" href="${safe.url}" />
<meta property="og:type" content="${escapeHtml(type)}" />
<meta property="og:site_name" content="${SITE_NAME}" />
<meta property="og:locale" content="fr_FR" />
<meta property="og:title" content="${safe.title}" />
<meta property="og:description" content="${safe.description}" />
<meta property="og:url" content="${safe.url}" />
<meta property="og:image" content="${safe.image}" />
<meta property="og:image:alt" content="${safe.imageAlt}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${safe.title}" />
<meta name="twitter:description" content="${safe.description}" />
<meta name="twitter:image" content="${safe.image}" />
</head>
<body>
<h1>${safe.title}</h1>
<p>${safe.description}</p>
<p><a href="${safe.url}">${escapeHtml(SITE_NAME)}</a></p>
</body>
</html>
`;
}

// Titre « Libellé — 9antra.tn » sans dépasser ~70 caractères.
export function brandedPreviewTitle(label, max = 70) {
  const suffix = ` — ${SITE_NAME}`;
  const text = previewText(label, Math.max(20, max - suffix.length));
  return text ? `${text}${suffix}` : HOME.title;
}
