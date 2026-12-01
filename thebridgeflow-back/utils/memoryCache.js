/* Caches en mémoire du serveur (fonctions PURES, testées dans
   tests/memoryCache.test.js). Un seul processus Node en production : ces
   caches sont vidés par les écritures du même processus. */

/* Valeur chargée à la demande, gardée ttlMs et partagée par les demandes
   simultanées (un seul chargement à la fois). clear() l'oublie aussitôt : un
   chargement déjà en cours à ce moment-là sert encore sa demande, mais n'est
   jamais gardé (il a pu lire l'état d'avant l'écriture). */
export function createRefreshableValue(load, { ttlMs, now = Date.now }) {
  let state = { value: undefined, expiresAt: 0, pending: null };

  return {
    async get() {
      const current = state;
      if (current.value !== undefined && now() < current.expiresAt) return current.value;
      if (!current.pending) {
        current.pending = new Promise((resolve) => resolve(load()))
          .then((fresh) => {
            if (state === current) {
              current.value = fresh;
              current.expiresAt = now() + ttlMs;
            }
            return fresh;
          })
          .finally(() => { current.pending = null; });
      }
      return current.pending;
    },
    clear() {
      state = { value: undefined, expiresAt: 0, pending: null };
    },
  };
}

/* Cache LRU borné par la taille totale de ses entrées (en octets) ; une entrée
   expire après ttlMs. Une entrée plus grande que maxBytes n'est jamais gardée. */
export function createByteLru({ maxBytes, ttlMs, now = Date.now }) {
  const entries = new Map();
  let totalBytes = 0;

  const remove = (key) => {
    const entry = entries.get(key);
    if (!entry) return;
    entries.delete(key);
    totalBytes -= entry.size;
  };

  return {
    get(key) {
      const entry = entries.get(key);
      if (!entry) return undefined;
      if (now() >= entry.expiresAt) {
        remove(key);
        return undefined;
      }
      // Réinsertion : la Map garde l'ordre d'insertion, la plus ancienne sort en premier.
      entries.delete(key);
      entries.set(key, entry);
      return entry.value;
    },
    set(key, value, size) {
      remove(key);
      if (!(size >= 0) || size > maxBytes) return;
      entries.set(key, { value, size, expiresAt: now() + ttlMs });
      totalBytes += size;
      while (totalBytes > maxBytes) remove(entries.keys().next().value);
    },
    delete: remove,
    clear() {
      entries.clear();
      totalBytes = 0;
    },
    get size() {
      return entries.size;
    },
    get bytes() {
      return totalBytes;
    },
  };
}
