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

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.png'],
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
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024, // 3 MB : le bundle JS principal pèse ~2,9 Mo
        // Ces chemins sont servis par le backend : le service worker ne doit pas
        // les remplacer par index.html (sinon un CV /uploads/x.pdf ouvre la page 404 de React).
        // Idem pour le sitemap (Express) et robots.txt ouverts dans un onglet.
        navigateFallbackDenylist: [/^\/api\//, /^\/uploads\//, /^\/media\//, /^\/sitemap\.xml$/, /^\/robots\.txt$/],
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // hero-girl.png (2,4 Mo) n'est référencée nulle part et og-default.png ne
        // sert qu'aux aperçus des réseaux sociaux : inutile de les précharger.
        // node_modules : valeur par défaut de Workbox, remplacée par cette liste.
        globIgnores: ['**/node_modules/**/*', '**/hero-girl.png', '**/og-default.png'],
        runtimeCaching: [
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
        ],
      },
    }),
  ],
})
