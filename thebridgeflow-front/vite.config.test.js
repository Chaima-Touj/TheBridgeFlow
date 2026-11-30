import test from "node:test";
import assert from "node:assert/strict";
import { isPublicApiGet, publicApiCacheGuard } from "./vite.config.js";

const ORIGIN = "https://9antra.tn";
const req = (path, { method = "GET", token } = {}) => {
  const url = new URL(path, ORIGIN);
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  return { url, request: new Request(url, { method, headers }) };
};

// Workbox recopie le code source dans sw.js : on rejoue la fonction
// reconstruite depuis son texte pour prouver qu'elle ne dépend de rien d'autre.
const rebuilt = (fn) => new Function(`return (${fn.toString()})`)();

test("public GET reads are cached", () => {
  for (const path of [
    "/api/settings",
    "/api/testimonial-screenshots",
    "/api/formations",
    "/api/formations/tech-map",
    "/api/formations/slug/react-js",
    "/api/formations/665f1c2ab1c2d3e4f5a6b7c8",
    "/api/news",
    "/api/news/665f1c2ab1c2d3e4f5a6b7c8",
    "/api/events",
    "/api/events/665f1c2ab1c2d3e4f5a6b7c8",
    "/api/offers",
    "/api/offers/meta/domains",
    "/api/offers/665f1c2ab1c2d3e4f5a6b7c8",
    "/api/drive-thumbnail/1AbCdEf",
    "/api/formations?category=web",
  ]) {
    assert.equal(isPublicApiGet(req(path)), true, path);
  }
});

test("private, admin and other API paths are never cached", () => {
  for (const path of [
    "/api/auth/me",
    "/api/applications",
    "/api/notifications",
    "/api/messages",
    "/api/enrollments",
    "/api/newsletter/subscribers",
    "/api/news/admin",
    "/api/events/admin",
    "/api/events/my-registrations",
    "/api/events/feedbacks/admin",
    "/api/events/665f1c2ab1c2d3e4f5a6b7c8/session-link",
    "/api/events/665f1c2ab1c2d3e4f5a6b7c8/registrations",
    "/api/offers/admin",
    "/api/settings/testimonials",
    "/api/drive-video/1AbCdEf",
    "/api/admin/users",
  ]) {
    assert.equal(isPublicApiGet(req(path)), false, path);
  }
});

test("requests with an Authorization header or another method are not cached", () => {
  assert.equal(isPublicApiGet(req("/api/formations", { token: "abc" })), false);
  assert.equal(isPublicApiGet(req("/api/settings", { method: "PATCH" })), false);
  assert.equal(isPublicApiGet(req("/api/offers", { method: "POST" })), false);
});

test("matcher still works once copied into the service worker", () => {
  const matcher = rebuilt(isPublicApiGet);
  assert.equal(matcher(req("/api/events")), true);
  assert.equal(matcher(req("/api/events/my-registrations")), false);
  assert.equal(matcher(req("/api/events", { token: "abc" })), false);
});

test("cache guard keeps only anonymous 200 responses that allow caching", async () => {
  const { cacheWillUpdate } = publicApiCacheGuard;
  const anonymous = new Request(`${ORIGIN}/api/formations`);
  const ok = new Response("[]", { status: 200 });

  assert.equal(await cacheWillUpdate({ request: anonymous, response: ok }), ok);
  assert.equal(await cacheWillUpdate({ request: anonymous, response: new Response("", { status: 500 }) }), null);
  assert.equal(await cacheWillUpdate({ request: anonymous, response: undefined }), null);
  assert.equal(await cacheWillUpdate({
    request: new Request(`${ORIGIN}/api/formations`, { headers: { Authorization: "Bearer abc" } }),
    response: new Response("[]", { status: 200 }),
  }), null);
  for (const cacheControl of ["no-store", "private, no-store", "Private"]) {
    assert.equal(await cacheWillUpdate({
      request: anonymous,
      response: new Response("[]", { status: 200, headers: { "Cache-Control": cacheControl } }),
    }), null, cacheControl);
  }
  assert.ok(await cacheWillUpdate({
    request: anonymous,
    response: new Response("[]", { status: 200, headers: { "Cache-Control": "public, max-age=86400" } }),
  }));
});

test("a cached response is never given to an authenticated request", async () => {
  const { cachedResponseWillBeUsed } = publicApiCacheGuard;
  const cached = new Response("[]");
  assert.equal(await cachedResponseWillBeUsed({ request: new Request(`${ORIGIN}/api/news`), cachedResponse: cached }), cached);
  assert.equal(await cachedResponseWillBeUsed({
    request: new Request(`${ORIGIN}/api/news`, { headers: { Authorization: "Bearer abc" } }),
    cachedResponse: cached,
  }), null);
});

// Même conversion que Workbox pour écrire sw.js (code des plugins remis sur
// une seule ligne) : le code produit doit rester valide et fonctionnel.
// Ignoré si les modules internes de workbox-build ont changé de place.
const workbox = await Promise.all([
  import("workbox-build/build/lib/runtime-caching-converter.js"),
  import("workbox-build/build/lib/module-registry.js"),
]).then(([converter, registry]) => ({
  runtimeCachingConverter: converter.runtimeCachingConverter ?? converter.default?.runtimeCachingConverter,
  ModuleRegistry: registry.ModuleRegistry ?? registry.default?.ModuleRegistry,
})).catch(() => null);

test("API route survives Workbox serialization into sw.js", { skip: !workbox }, async () => {
  const code = workbox.runtimeCachingConverter(new workbox.ModuleRegistry(), [{
    urlPattern: isPublicApiGet,
    handler: "NetworkFirst",
    options: { cacheName: "api-cache", expiration: { maxEntries: 100 }, networkTimeoutSeconds: 10, plugins: [publicApiCacheGuard] },
  }]).join("\n");

  const routes = [];
  new Function(
    "workbox_routing_registerRoute", "workbox_strategies_NetworkFirst", "workbox_expiration_ExpirationPlugin",
    code,
  )(
    (match, strategy, method) => routes.push({ match, strategy, method }),
    function NetworkFirst(options) { this.options = options; },
    function ExpirationPlugin() {},
  );

  assert.equal(routes.length, 1);
  const [{ match, strategy, method }] = routes;
  assert.equal(method, "GET");
  assert.equal(match(req("/api/offers")), true);
  assert.equal(match(req("/api/offers/admin")), false);

  const guard = strategy.options.plugins.find((plugin) => plugin.cacheWillUpdate);
  const authed = new Request(`${ORIGIN}/api/news`, { headers: { Authorization: "Bearer abc" } });
  const ok = new Response("[]");
  assert.equal(await guard.cacheWillUpdate({ request: authed, response: new Response("[]") }), null);
  assert.equal(await guard.cacheWillUpdate({ request: new Request(`${ORIGIN}/api/news`), response: ok }), ok);
  assert.equal(await guard.cachedResponseWillBeUsed({ request: authed, cachedResponse: ok }), null);
});
