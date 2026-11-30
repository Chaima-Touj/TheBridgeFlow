// Vide le cache des réponses API du service worker (Workbox « api-cache »,
// voir vite.config.js) à la déconnexion et sur un 401 : une réponse privée
// mise en cache ne doit pas être servie hors ligne au prochain utilisateur du
// même navigateur. Défense en profondeur : le SW ne met en cache que des
// endpoints publics. Fichier sans React ni Vite : testé avec node --test.
export const PRIVATE_CACHE_MARKER = "api-cache";

export function isPrivateCacheName(name) {
  return typeof name === "string" && name.includes(PRIVATE_CACHE_MARKER);
}

// Lecture protégée : caches est absent hors contexte sécurisé (http) ou en
// Node, et certains navigateurs bloquent le stockage en navigation privée.
function defaultCacheStorage() {
  try {
    return globalThis.caches;
  } catch {
    return undefined;
  }
}

async function deletePrivateCaches(cacheStorage) {
  if (!cacheStorage || typeof cacheStorage.keys !== "function" || typeof cacheStorage.delete !== "function") {
    return [];
  }
  const names = await cacheStorage.keys();
  const targets = (Array.isArray(names) ? names : []).filter(isPrivateCacheName);
  const results = await Promise.allSettled(targets.map((name) => cacheStorage.delete(name)));
  return targets.filter((_, index) => results[index].status === "fulfilled" && results[index].value === true);
}

/**
 * Supprime les caches dont le nom contient « api-cache ».
 * Ne rejette jamais : la déconnexion ne doit pas échouer à cause du cache.
 * @param {object} [options]
 * @param {CacheStorage} [options.cacheStorage] - window.caches par défaut
 * @param {number} [options.timeoutMs] - abandonne l'attente après ce délai
 *   (la suppression continue en arrière-plan), pour ne pas bloquer une redirection
 * @returns {Promise<string[]>} noms des caches supprimés
 */
export function clearPrivateCaches({ cacheStorage = defaultCacheStorage(), timeoutMs } = {}) {
  // Fonction async : toute exception (keys, delete) devient un rejet, absorbé ici.
  const clearing = deletePrivateCaches(cacheStorage).catch(() => []);
  if (!(timeoutMs > 0)) return clearing;

  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve([]), timeoutMs);
  });
  return Promise.race([clearing, timeout]).finally(() => clearTimeout(timer));
}
