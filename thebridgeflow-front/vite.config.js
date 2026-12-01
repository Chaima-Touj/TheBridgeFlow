import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// Lectures API que le service worker peut garder en cache : uniquement les
// GET publics et anonymes (paramètres du site, formations, actualités,
// événements, offres, captures de témoignages, vignettes Drive). Le reste de
// /api (compte, candidatures, messages, admin, /api/drive-video en requêtes
// Range...) ne correspond à aucune route et passe directement au réseau.
// Workbox recopie le code source de cette fonction dans sw.js : elle doit
// rester autonome (aucune variable extérieure, pas de commentaire interne,
// points-virgules explicites car le code peut être remis sur une seule ligne).
export const isPublicApiGet = ({ url, request }) => {
  if (request.method !== 'GET' || request.headers.has('Authorization')) return false;
  const publicPaths = [
    /^\/api\/settings\/?$/,
    /^\/api\/testimonial-screenshots\/?$/,
    /^\/api\/formations(?:\/slug)?(?:\/[^/]+)?\/?$/,
    /^\/api\/news(?:\/(?!admin\/?$)[^/]+)?\/?$/,
    /^\/api\/events(?:\/(?!admin\/?$|my-registrations\/?$)[^/]+)?\/?$/,
    /^\/api\/offers(?:\/meta\/domains|\/(?!admin\/?$)[^/]+)?\/?$/,
    /^\/api\/drive-thumbnail\/[^/]+\/?$/,
  ];
  return publicPaths.some((pattern) => pattern.test(url.pathname));
}

// Garde-fou du cache API, en plus du filtre ci-dessus : une réponse liée à
// un utilisateur connecté (en-tête Authorization) ou marquée no-store/private
// n'est jamais écrite ni relue. Seules les réponses 200 sont gardées (ce
// plugin remplace le filtre par défaut de NetworkFirst).
// Fonctions fléchées et points-virgules obligatoires : Workbox sérialise ces
// fonctions puis met tout le code des plugins sur une seule ligne.
export const publicApiCacheGuard = {
  cacheWillUpdate: async ({ request, response }) => {
    if (!response || response.status !== 200) return null;
    if (request.headers.has('Authorization')) return null;
    const cacheControl = (response.headers.get('Cache-Control') || '').toLowerCase();
    if (cacheControl.includes('no-store') || cacheControl.includes('private')) return null;
    return response;
  },
  cachedResponseWillBeUsed: async ({ request, cachedResponse }) =>
    (request.headers.has('Authorization') ? null : cachedResponse),
}

// Fichiers du build (/assets/, nom avec hash, donc immuables) : servis depuis
// le cache une fois téléchargés. Couvre les chunks non préchargés (tableau de
// bord, administration). Même contrainte de sérialisation que ci-dessus.
export const isBuildAsset = ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/assets/')

// Images servies par l'API (/api/images/<type>/<id>?v=<hash>) : l'URL change
// quand l'image change, la réponse peut donc rester en cache. Nom de cache
// sans « api-cache » : il n'est pas vidé à la déconnexion
// (utils/clearPrivateCaches.js), ces images sont publiques.
export const isApiImage = ({ url, request }) => request.method === 'GET' && url.pathname.startsWith('/api/images/')

// Pages réservées aux comptes connectés (tableau de bord étudiant et admin).
const PRIVATE_PAGE = /[\\/]src[\\/]pages[\\/](?:dashboard|offers|applications|interviews|ai|settings|notifications|messages)[\\/]/

// Fichiers JS/CSS du build atteignables par un visiteur des pages publiques :
// le point d'entrée, ses imports, et les imports dynamiques sauf les pages
// privées (et donc tout ce qu'elles seules utilisent : graphiques, PDF...).
// Calculé sur le graphe d'imports plutôt que sur les noms de fichiers, que
// rolldown choisit librement pour les chunks partagés.
export function publicBuildFiles(bundle, isPrivatePage = (id) => PRIVATE_PAGE.test(id)) {
  const chunks = new Map(Object.values(bundle).filter((file) => file.type === 'chunk').map((chunk) => [chunk.fileName, chunk]))
  const isPdfViewerChunk = (chunk) => Object.keys(chunk?.modules ?? {}).some((id) => /node_modules[\\/]pdfjs-dist[\\/]/i.test(id))
  const files = new Set()
  const queue = [...chunks.values()].filter((chunk) => chunk.isEntry).map((chunk) => chunk.fileName)
  while (queue.length) {
    const chunk = chunks.get(queue.pop())
    if (!chunk || files.has(chunk.fileName) || isPdfViewerChunk(chunk)) continue
    files.add(chunk.fileName)
    for (const css of chunk.viteMetadata?.importedCss ?? []) files.add(css)
    queue.push(...chunk.imports)
    for (const name of chunk.dynamicImports) {
      const target = chunks.get(name)
      if (!isPdfViewerChunk(target) && (!target?.facadeModuleId || !isPrivatePage(target.facadeModuleId))) queue.push(name)
    }
  }
  return files
}

// Le service worker ne précharge que les JS/CSS des pages publiques : un
// visiteur ne télécharge plus en arrière-plan le code de l'administration.
// Les autres chunks arrivent à la première visite (route /assets/ ci-dessous).
export function precachePublicChunks() {
  let publicFiles = new Set()
  return {
    plugin: {
      name: 'precache-public-chunks',
      apply: 'build',
      generateBundle(_, bundle) {
        publicFiles = publicBuildFiles(bundle)
      },
    },
    manifestTransform: async (entries) => ({
      // Ensemble vide (plugin non exécuté) : on garde tout plutôt que rien.
      manifest: publicFiles.size
        ? entries.filter((entry) => !/^assets\/.+\.(?:js|css)$/.test(entry.url) || publicFiles.has(entry.url))
        : entries,
    }),
  }
}

// Routes du service worker, dans l'ordre de priorité (exportées pour les tests).
export const runtimeCaching = [
  {
    urlPattern: isBuildAsset,
    handler: 'CacheFirst',
    options: {
      cacheName: 'assets-cache',
      expiration: {
        maxEntries: 200,
        maxAgeSeconds: 60 * 60 * 24 * 60, // 60 jours
        purgeOnQuotaError: true,
      },
    },
  },
  {
    urlPattern: isPublicApiGet,
    handler: 'NetworkFirst',
    options: {
      cacheName: 'api-cache',
      expiration: {
        maxEntries: 100,
        maxAgeSeconds: 60 * 60 * 24, // 24h
      },
      networkTimeoutSeconds: 10,
      plugins: [publicApiCacheGuard],
    },
  },
  {
    urlPattern: isApiImage,
    handler: 'CacheFirst',
    options: {
      cacheName: 'media-image-cache',
      expiration: {
        maxEntries: 100,
        maxAgeSeconds: 60 * 60 * 24 * 30, // 30 jours
        purgeOnQuotaError: true,
      },
    },
  },
  {
    urlPattern: /\.(?:png|jpg|jpeg|svg|gif|webp|ico)$/,
    handler: 'CacheFirst',
    options: {
      cacheName: 'image-cache',
      expiration: {
        maxEntries: 50,
        maxAgeSeconds: 60 * 60 * 24 * 30, // 30 jours
      },
    },
  },
]

const precache = precachePublicChunks()

// https://vite.dev/config/
export default defineConfig({
  build: {
    rolldownOptions: {
      output: {
        // Le worker de pdf.js est fourni en .mjs : le nginx de production sert
        // cette extension en application/octet-stream, que le navigateur refuse
        // d'exécuter (X-Content-Type-Options: nosniff) → lecteur PDF en panne.
        // Publié en .js, il est servi en application/javascript.
        assetFileNames: (asset) => (/\.mjs$/i.test(asset.names?.[0] ?? asset.name ?? '') ? 'assets/[name]-[hash].js' : 'assets/[name]-[hash][extname]'),
        // Bibliothèques lourdes réservées au tableau de bord, dans des chunks
        // nommés : jamais chargées par les pages publiques.
        codeSplitting: {
          // Sans cela, un groupe aspire aussi les dépendances de ses modules
          // (React compris) et le point d'entrée finit par l'importer.
          includeDependenciesRecursively: false,
          groups: [
            {
              name: 'vendor-pdf',
              test: /node_modules[\\/](?:jspdf|jspdf-autotable|fast-png|iobuffer|pako|fflate)[\\/]/,
            },
            {
              name: 'vendor-charts',
              test: /node_modules[\\/](?:recharts|@reduxjs[\\/]toolkit|redux|redux-thunk|react-redux|reselect|immer|d3-[^\\/]+|internmap|victory-vendor|decimal\.js-light|es-toolkit|eventemitter3|tiny-invariant)[\\/]/,
            },
            {
              name: 'vendor-markdown',
              test: /node_modules[\\/](?:react-markdown|remark-[^\\/]+|rehype-[^\\/]+|micromark[^\\/]*|mdast-util-[^\\/]+|hast-util-[^\\/]+|unist-util-[^\\/]+|unified|vfile[^\\/]*|property-information|devlop|bail|trough|is-plain-obj|extend|comma-separated-tokens|space-separated-tokens|html-url-attributes|style-to-js|style-to-object|inline-style-parser|estree-util-is-identifier-name|ccount|character-entities[^\\/]*|decode-named-character-reference|markdown-table|longest-streak|zwitch|trim-lines|html-void-elements|web-namespaces|parse-entities|is-alphabetical|is-alphanumerical|is-decimal|is-hexadecimal|character-reference-invalid|stringify-entities|escape-string-regexp|hastscript|hast-to-hyperscript)[\\/]/,
            },
          ],
        },
      },
    },
  },
  plugins: [
    react(),
    precache.plugin,
    VitePWA({
      registerType: 'autoUpdate',
      // Icônes du manifeste déjà couvertes par globPatterns (évite les doublons).
      includeManifestIcons: false,
      manifest: {
        name: '9antra.tn',
        short_name: '9antra.tn',
        description: '9antra.tn accompagne les étudiants et jeunes professionnels grâce à des formations, des offres de stage et de PFE, ainsi qu’un suivi personnalisé des projets de fin d’études.',
        lang: 'fr',
        theme_color: '#2563EB',
        background_color: '#2563EB',
        display: 'standalone',
        scope: '/',
        start_url: '/',
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        // Taille maximale par défaut (2 Mo) : depuis le découpage par page,
        // aucun fichier préchargé n'en approche.
        // Ces chemins sont servis par le backend : le service worker ne doit pas
        // les remplacer par index.html (sinon un CV /uploads/x.pdf ouvre la page 404 de React).
        // Idem pour le sitemap (Express) et robots.txt ouverts dans un onglet.
        navigateFallbackDenylist: [/^\/api\//, /^\/uploads\//, /^\/media\//, /^\/sitemap\.xml$/, /^\/robots\.txt$/],
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // Non préchargés : og-default.png (aperçus des réseaux sociaux), email/
        // (logo des emails envoyés par le backend), avatars par défaut (mis en
        // cache à leur premier affichage, route des images), police latin-ext
        // (téléchargée seulement si un texte en a besoin), icons.svg (inutilisé).
        // node_modules : valeur par défaut de Workbox, remplacée par cette liste.
        globIgnores: [
          '**/node_modules/**/*',
          '**/og-default.png',
          '**/email/**',
          '**/images/avatars/**',
          '**/icons.svg',
          '**/fonts/inter-latin-ext-*.woff2',
        ],
        // JS/CSS : seulement ceux des pages publiques (voir publicBuildFiles).
        manifestTransforms: [precache.manifestTransform],
        runtimeCaching,
      },
    }),
  ],
})
