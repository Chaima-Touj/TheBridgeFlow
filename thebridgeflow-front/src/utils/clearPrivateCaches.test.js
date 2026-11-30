import test from "node:test";
import assert from "node:assert/strict";
import { clearPrivateCaches, isPrivateCacheName } from "./clearPrivateCaches.js";

// Faux CacheStorage minimal : keys() et delete() comme l'API Cache du navigateur.
function fakeCacheStorage(initialNames, { failDeleteFor = [] } = {}) {
  const names = new Set(initialNames);
  return {
    names,
    async keys() {
      return [...names];
    },
    async delete(name) {
      if (failDeleteFor.includes(name)) throw new Error("quota");
      return names.delete(name);
    },
  };
}

test("only caches whose name contains api-cache are recognised", () => {
  assert.equal(isPrivateCacheName("api-cache"), true);
  assert.equal(isPrivateCacheName("workbox-runtime-api-cache-v2"), true);
  assert.equal(isPrivateCacheName("image-cache"), false);
  assert.equal(isPrivateCacheName("workbox-precache-v2-https://9antra.tn/"), false);
  assert.equal(isPrivateCacheName(undefined), false);
});

test("deletes the API cache and keeps the others", async () => {
  const storage = fakeCacheStorage(["api-cache", "image-cache", "workbox-precache-v2-https://9antra.tn/"]);
  const deleted = await clearPrivateCaches({ cacheStorage: storage });
  assert.deepEqual(deleted, ["api-cache"]);
  assert.deepEqual([...storage.names], ["image-cache", "workbox-precache-v2-https://9antra.tn/"]);
});

test("nothing to delete: resolves with an empty list", async () => {
  assert.deepEqual(await clearPrivateCaches({ cacheStorage: fakeCacheStorage(["image-cache"]) }), []);
});

test("environment without Cache API never throws", async () => {
  assert.deepEqual(await clearPrivateCaches({ cacheStorage: undefined }), []);
  assert.deepEqual(await clearPrivateCaches({ cacheStorage: null }), []);
  assert.deepEqual(await clearPrivateCaches({ cacheStorage: {} }), []);
  // Node n'a pas window.caches : la valeur par défaut doit aussi fonctionner.
  assert.deepEqual(await clearPrivateCaches(), []);
});

test("errors from keys() or delete() are swallowed", async () => {
  const brokenKeys = { keys: async () => { throw new Error("SecurityError"); }, delete: async () => true };
  assert.deepEqual(await clearPrivateCaches({ cacheStorage: brokenKeys }), []);

  const throwingKeys = { keys: () => { throw new Error("SecurityError"); }, delete: async () => true };
  assert.deepEqual(await clearPrivateCaches({ cacheStorage: throwingKeys }), []);

  const storage = fakeCacheStorage(["api-cache", "old-api-cache"], { failDeleteFor: ["api-cache"] });
  assert.deepEqual(await clearPrivateCaches({ cacheStorage: storage }), ["old-api-cache"]);
});

test("timeout stops waiting for a Cache API that never answers", async () => {
  const hanging = { keys: () => new Promise(() => {}), delete: async () => true };
  const started = Date.now();
  assert.deepEqual(await clearPrivateCaches({ cacheStorage: hanging, timeoutMs: 20 }), []);
  assert.ok(Date.now() - started < 1000);
});

test("timeout does not cut a fast deletion short", async () => {
  const storage = fakeCacheStorage(["api-cache"]);
  assert.deepEqual(await clearPrivateCaches({ cacheStorage: storage, timeoutMs: 1000 }), ["api-cache"]);
});
