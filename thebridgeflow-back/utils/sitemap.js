/* Génération PURE de /sitemap.xml (aucun accès base de données : server.js
   lit les documents et les passe ici). Testée dans tests/sitemap.test.js.
   Les <loc> pointent vers le FRONTEND (CLIENT_URL), pas vers l'API. */

// Pages publiques réelles de thebridgeflow-front/src/App.jsx (hors pages de
// compte, d'aperçu et de liens à jeton). À tenir à jour avec les routes.
export const STATIC_SITEMAP_PATHS = Object.freeze([
  "/", "/formations", "/pack-pfe", "/summer-camp", "/offers", "/events",
  "/tarifs", "/blog", "/guides", "/aide", "/about", "/contact", "/testimonials",
  "/ceremonie", "/ceremonie/archives", "/presentations-pfe", "/rapports-stage-pfe",
  "/mentions-legales", "/confidentialite", "/cgu",
]);

// Le XML est régénéré au plus toutes les 10 minutes (robots qui repassent
// souvent : on évite 4 requêtes MongoDB à chaque passage).
export const SITEMAP_CACHE_TTL_MS = 10 * 60 * 1000;

const XML_ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };

export function escapeXml(value) {
  return String(value).replace(/[&<>"']/g, (char) => XML_ENTITIES[char]);
}

// Date et heure W3C complètes (UTC, à la seconde) pour <lastmod>, tirées du
// vrai updatedAt (les compteurs de vues ne le modifient plus) : les moteurs
// repèrent ainsi plusieurs modifications dans la même journée. Rien si la
// date est absente ou invalide.
export function toSitemapDate(value) {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().replace(/\.\d{3}Z$/, "Z");
}

function documentId(doc) {
  const id = doc?._id ?? doc?.id;
  return id == null ? "" : String(id);
}

function renderUrl({ loc, lastmod }) {
  const lastmodTag = lastmod ? `<lastmod>${escapeXml(lastmod)}</lastmod>` : "";
  return `  <url><loc>${escapeXml(loc)}</loc>${lastmodTag}</url>`;
}

export function buildSitemapXml({
  siteUrl,
  staticPaths = STATIC_SITEMAP_PATHS,
  formations = [],
  offers = [],
  events = [],
  news = [],
  studentWorks = [],
} = {}) {
  // Sans « / » final : évite les doubles barres (https://9antra.tn//offers).
  const base = String(siteUrl || "").replace(/\/+$/, "");
  // Segment encodé (slug accentué, etc.) ; document sans identifiant ignoré.
  const dynamic = (docs, prefix, keyOf) => (docs || []).flatMap((doc) => {
    const key = keyOf(doc);
    return key
      ? [{ loc: `${base}${prefix}${encodeURIComponent(key)}`, lastmod: toSitemapDate(doc?.updatedAt) }]
      : [];
  });

  const entries = [
    ...staticPaths.map((path) => ({ loc: `${base}${path}` })),
    ...dynamic(formations, "/formations/", (doc) => (typeof doc?.slug === "string" ? doc.slug.trim() : "")),
    ...dynamic(offers, "/offers/", documentId),
    ...dynamic(events, "/events/", documentId),
    ...dynamic(news, "/blog/", documentId),
    ...(studentWorks || []).flatMap((doc) => {
      const id = documentId(doc);
      const prefix = doc?.kind === "presentation" ? "/presentations-pfe/" : doc?.kind === "report" ? "/rapports-stage-pfe/" : "";
      return id && prefix ? [{ loc: `${base}${prefix}${encodeURIComponent(id)}`, lastmod: toSitemapDate(doc?.updatedAt) }] : [];
    }),
  ];

  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    entries.map(renderUrl).join("\n") +
    `\n</urlset>\n`
  );
}

/* Cache mémoire à durée limitée autour d'un chargement asynchrone :
   - les requêtes simultanées partagent le même chargement ;
   - un échec n'est jamais mis en cache ; s'il existe une version précédente,
     elle est resservie (sitemap un peu ancien plutôt qu'une erreur 500). */
export function createTtlCache(load, { ttlMs = SITEMAP_CACHE_TTL_MS, now = Date.now, onStaleError } = {}) {
  let value;
  let expiresAt = 0;
  let pending = null;

  return {
    async get() {
      if (value !== undefined && now() < expiresAt) return value;
      if (!pending) {
        pending = Promise.resolve()
          .then(load)
          .then((fresh) => {
            value = fresh;
            expiresAt = now() + ttlMs;
            return fresh;
          })
          .catch((error) => {
            if (value === undefined) throw error;
            onStaleError?.(error);
            return value;
          })
          .finally(() => { pending = null; });
      }
      return pending;
    },
    clear() {
      value = undefined;
      expiresAt = 0;
    },
  };
}
