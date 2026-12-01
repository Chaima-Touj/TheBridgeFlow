import test from "node:test";
import assert from "node:assert/strict";
import { createByteLru, createRefreshableValue } from "../utils/memoryCache.js";

function clock(start = 1000) {
  let time = start;
  return { now: () => time, advance: (ms) => { time += ms; } };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

test("refreshable value: loaded once, kept for ttl, then reloaded", async () => {
  const time = clock();
  let loads = 0;
  const cache = createRefreshableValue(async () => ({ n: ++loads }), { ttlMs: 60_000, now: time.now });
  assert.deepEqual(await cache.get(), { n: 1 });
  time.advance(59_999);
  assert.deepEqual(await cache.get(), { n: 1 });
  time.advance(1);
  assert.deepEqual(await cache.get(), { n: 2 });
  assert.equal(loads, 2);
});

test("refreshable value: simultaneous requests share one load", async () => {
  const pending = deferred();
  let loads = 0;
  const cache = createRefreshableValue(() => { loads += 1; return pending.promise; }, { ttlMs: 60_000 });
  const results = Promise.all([cache.get(), cache.get(), cache.get()]);
  pending.resolve("ok");
  assert.deepEqual(await results, ["ok", "ok", "ok"]);
  assert.equal(loads, 1);
});

test("refreshable value: clear() forgets the value and never keeps a load started before it", async () => {
  const loads = [];
  const cache = createRefreshableValue(() => {
    const next = deferred();
    loads.push(next);
    return next.promise;
  }, { ttlMs: 60_000 });

  const before = cache.get();
  cache.clear(); // écriture pendant la lecture
  const after = cache.get();
  assert.equal(loads.length, 2, "a new load starts after clear()");
  loads[0].resolve("old");
  loads[1].resolve("new");
  assert.equal(await before, "old", "the earlier request still gets an answer");
  assert.equal(await after, "new");
  assert.equal(await cache.get(), "new", "only the load started after clear() is kept");
  assert.equal(loads.length, 2);

  cache.clear();
  const third = cache.get();
  assert.equal(loads.length, 3);
  loads[2].resolve("newer");
  assert.equal(await third, "newer");
});

test("refreshable value: a failed load is not kept", async () => {
  let attempt = 0;
  const cache = createRefreshableValue(async () => {
    attempt += 1;
    if (attempt === 1) throw new Error("db down");
    return "ok";
  }, { ttlMs: 60_000 });
  await assert.rejects(cache.get(), /db down/);
  assert.equal(await cache.get(), "ok");
});

test("byte LRU: evicts the least recently used entries beyond maxBytes", () => {
  const lru = createByteLru({ maxBytes: 100, ttlMs: 60_000 });
  lru.set("a", "A", 40);
  lru.set("b", "B", 40);
  assert.equal(lru.get("a"), "A"); // a devient la plus récente
  lru.set("c", "C", 40); // 120 > 100 : b sort
  assert.equal(lru.get("b"), undefined);
  assert.equal(lru.get("a"), "A");
  assert.equal(lru.get("c"), "C");
  assert.equal(lru.bytes, 80);
  assert.equal(lru.size, 2);

  lru.set("a", "A2", 10); // remplacement : taille recomptée
  assert.equal(lru.bytes, 50);
  assert.equal(lru.get("a"), "A2");

  lru.set("huge", "H", 101); // plus grand que la limite : jamais gardé
  assert.equal(lru.get("huge"), undefined);
  assert.equal(lru.bytes, 50);

  lru.delete("c");
  assert.equal(lru.get("c"), undefined);
  assert.equal(lru.bytes, 10);
  lru.clear();
  assert.equal(lru.size, 0);
  assert.equal(lru.bytes, 0);
});

test("byte LRU: entries expire after ttl", () => {
  const time = clock();
  const lru = createByteLru({ maxBytes: 100, ttlMs: 1000, now: time.now });
  lru.set("a", "A", 10);
  time.advance(999);
  assert.equal(lru.get("a"), "A");
  time.advance(1);
  assert.equal(lru.get("a"), undefined);
  assert.equal(lru.bytes, 0);
});
