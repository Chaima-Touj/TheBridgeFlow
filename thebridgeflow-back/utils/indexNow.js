/* IndexNow (Bing, Yandex, Seznam, Naver…) : signale aux moteurs les pages
   publiques modifiées sans attendre leur prochain passage. Fonctions PURES
   (configuration, choix des adresses, corps de la requête, suite à donner à
   une réponse), testées dans tests/indexNow.test.js ; le travail périodique
   (lecture en base + envoi) est dans services/indexNow.service.js. */
import { pageUrl, siteUrlFromEnv } from "./linkPreview.js";

// Clé publique du site : le front sert https://9antra.tn/<clé>.txt (contenu = la clé).
export const INDEXNOW_DEFAULT_KEY = "f6cd95100ef60ee0188fe803f245138e";
export const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";
export const INDEXNOW_INTERVAL_MS = 15 * 60 * 1000;
// Premier passage après le démarrage : contenus modifiés depuis 30 minutes.
export const INDEXNOW_FIRST_WINDOW_MS = 30 * 60 * 1000;
// Limite du protocole par requête.
export const INDEXNOW_MAX_URLS = 10000;
// Réponse 429 : pause de 30 minutes, doublée à chaque nouveau 429 (6 heures au plus).
export const INDEXNOW_BACKOFF_MIN_MS = 30 * 60 * 1000;
export const INDEXNOW_BACKOFF_MAX_MS = 6 * 60 * 60 * 1000;
export const PRODUCTION_SITE_URL = "https://9antra.tn";

// Clé valide pour le protocole : 8 à 128 caractères a-z, A-Z, 0-9 ou « - ».
export const isValidIndexNowKey = (key) => /^[A-Za-z0-9-]{8,128}$/.test(String(key ?? ""));

/* Actif uniquement en production, pour https://9antra.tn, sauf
   INDEXNOW_DISABLED=true. INDEXNOW_KEY remplace la clé par défaut (le
   fichier <clé>.txt du front doit alors être mis à jour). */
export function indexNowConfig(env = process.env) {
  const siteUrl = siteUrlFromEnv(env);
  const key = String(env.INDEXNOW_KEY || INDEXNOW_DEFAULT_KEY).trim();
  const enabled = env.NODE_ENV === "production"
    && siteUrl === PRODUCTION_SITE_URL
    && env.INDEXNOW_DISABLED !== "true"
    && isValidIndexNowKey(key);
  return {
    enabled,
    key,
    siteUrl,
    host: new URL(PRODUCTION_SITE_URL).host,
    keyLocation: `${siteUrl}/${key}.txt`,
  };
}

const documentId = (doc) => (doc?._id === undefined || doc?._id === null ? "" : String(doc._id));

/* Adresses à signaler pour des contenus publics modifiés : leurs pages, les
   pages de liste qui les affichent et l'accueil (seulement si quelque chose
   a changé). Sans doublon, dans un ordre stable. */
export function collectIndexNowUrls({ siteUrl, formations = [], offers = [], events = [], news = [], studentWorks = [] } = {}) {
  const urls = new Set();
  const lists = new Set();
  const add = (path) => urls.add(pageUrl(siteUrl, path));
  for (const formation of formations || []) {
    const slug = typeof formation?.slug === "string" ? formation.slug.trim() : "";
    if (!slug) continue;
    add(`/formations/${slug}`);
    // La liste des formations est aussi affichée par le Pack PFE et le Summer Camp.
    for (const path of ["/formations", "/pack-pfe", "/summer-camp"]) lists.add(path);
  }
  const byId = (docs, prefix, listPath) => {
    for (const doc of docs || []) {
      const id = documentId(doc);
      if (!id) continue;
      add(`${prefix}/${id}`);
      lists.add(listPath);
    }
  };
  byId(offers, "/offers", "/offers");
  byId(events, "/events", "/events");
  byId(news, "/blog", "/blog");
  byId((studentWorks || []).filter((work) => work?.kind === "presentation"), "/presentations-pfe", "/presentations-pfe");
  byId((studentWorks || []).filter((work) => work?.kind === "report"), "/rapports-stage-pfe", "/rapports-stage-pfe");
  if (!urls.size) return [];
  for (const path of lists) add(path);
  add("/");
  return [...urls].slice(0, INDEXNOW_MAX_URLS);
}

export function indexNowPayload({ host, key, keyLocation }, urlList) {
  return { host, key, keyLocation, urlList };
}

/* Suite à donner à une réponse (status 0 = erreur réseau ou délai dépassé) :
   - advance : les contenus jusqu'à ce passage sont traités (sinon ils seront
     renvoyés au prochain passage) ;
   - backoff : pause demandée par le moteur (429). */
export function indexNowOutcome(status) {
  if (status === 200 || status === 202) return { ok: true, advance: true, backoff: false };
  if (status === 429) return { ok: false, advance: false, backoff: true };
  // Requête refusée (clé, hôte ou adresses) : la renvoyer telle quelle ne changerait rien.
  if (status === 400 || status === 403 || status === 422) return { ok: false, advance: true, backoff: false };
  return { ok: false, advance: false, backoff: false };
}

// Durée de la pause après un 429 (Retry-After en secondes pris en compte s'il est plus long).
export function nextBackoffMs(previousMs, retryAfter) {
  const doubled = previousMs ? Math.min(previousMs * 2, INDEXNOW_BACKOFF_MAX_MS) : INDEXNOW_BACKOFF_MIN_MS;
  const seconds = Number(retryAfter);
  const requested = Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds * 1000, INDEXNOW_BACKOFF_MAX_MS) : 0;
  return Math.max(doubled, requested);
}
