import test from "node:test";
import assert from "node:assert/strict";
import {
  isPublicApiGet, publicApiCacheGuard, isBuildAsset, isApiImage,
  runtimeCaching, publicBuildFiles, precachePublicChunks,
} from "./vite.config.js";

const ORIGIN = "https://9antra.tn";
const req = (path, { method = "GET", token } = {}) => {
  const url = new URL(path, ORIGIN);
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  return { url, request: new Request(url, { method, headers }), sameOrigin: url.origin === ORIGIN };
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

test("hashed build files are served from the cache, same origin only", () => {
  assert.equal(isBuildAsset(req("/assets/index-AbC123.js")), true);
  assert.equal(isBuildAsset(req("/assets/AdminStatistics-AbC123.css")), true);
  assert.equal(isBuildAsset(req("https://cdn.example.com/assets/x.js")), false);
  assert.equal(isBuildAsset(req("/api/assets/x.js")), false);
  assert.equal(isBuildAsset(req("/fonts/inter-latin-wght-normal.woff2")), false);
  assert.equal(rebuilt(isBuildAsset)(req("/assets/en-AbC123.js")), true);
});

test("versioned API images are cached, other API calls are not", () => {
  assert.equal(isApiImage(req("/api/images/news/665f1c2ab1c2d3e4f5a6b7c8?v=0123456789ab")), true);
  assert.equal(isApiImage(req("/api/images/testimonial/665f1c2ab1c2d3e4f5a6b7c8")), true);
  assert.equal(isApiImage(req("/api/images/news/abc", { method: "POST" })), false);
  assert.equal(isApiImage(req("/api/news")), false);
  assert.equal(isApiImage(req("/api/imagesx/news/abc")), false);
  assert.equal(rebuilt(isApiImage)(req("/api/images/ceremony/abc?v=1")), true);
});

test("only the public API cache is emptied at logout", () => {
  // utils/clearPrivateCaches.js supprime tout cache dont le nom contient « api-cache ».
  const names = runtimeCaching.map((route) => route.options.cacheName);
  assert.equal(new Set(names).size, names.length);
  const cleared = runtimeCaching.filter((route) => route.options.cacheName.includes("api-cache"));
  assert.deepEqual(cleared.map((route) => route.urlPattern), [isPublicApiGet]);
});

test("every runtime route survives Workbox serialization into sw.js", { skip: !workbox }, async () => {
  for (const { urlPattern } of runtimeCaching) {
    if (typeof urlPattern === "function") assert.doesNotThrow(() => rebuilt(urlPattern), urlPattern.name);
  }
  const code = workbox.runtimeCachingConverter(new workbox.ModuleRegistry(), runtimeCaching).join("\n");
  const routes = [];
  function Strategy(options) { this.options = options; }
  new Function(
    "workbox_routing_registerRoute", "workbox_strategies_NetworkFirst", "workbox_strategies_CacheFirst", "workbox_expiration_ExpirationPlugin",
    code,
  )(
    (match, strategy, method) => routes.push({ match, strategy, method }),
    Strategy,
    Strategy,
    function ExpirationPlugin() {},
  );
  assert.equal(routes.length, runtimeCaching.length);

  // Même ordre que Workbox : la première route qui répond l'emporte.
  const routeFor = (path, options) => {
    const params = req(path, options);
    return routes.findIndex(({ match }) => (match instanceof RegExp ? match.test(params.url.href) : match(params)));
  };
  const cacheOf = (path, options) => runtimeCaching[routeFor(path, options)]?.options.cacheName ?? null;
  assert.equal(cacheOf("/assets/index-AbC123.js"), "assets-cache");
  assert.equal(cacheOf("/assets/logo-AbC123.png"), "assets-cache");
  assert.equal(cacheOf("/api/offers"), "api-cache");
  assert.equal(cacheOf("/api/offers/admin"), null);
  assert.equal(cacheOf("/api/images/news/abc?v=0123456789ab"), "media-image-cache");
  assert.equal(cacheOf("/images/avatars/avatar-femme.png"), "image-cache");
  assert.equal(cacheOf("/api/auth/me"), null);
  assert.ok(routes.every(({ method }) => method === "GET"));
});

// Bundle factice au format rolldown/Vite (generateBundle).
const chunk = (fileName, { isEntry = false, imports = [], dynamicImports = [], facadeModuleId = null, css = [] } = {}) => ({
  type: "chunk", fileName, isEntry, imports, dynamicImports, facadeModuleId, viteMetadata: { importedCss: new Set(css) },
});
const fakeBundle = () => Object.fromEntries([
  chunk("assets/index.js", { isEntry: true, imports: ["assets/react.js"], dynamicImports: ["assets/LandingPage.js", "assets/AdminStatistics.js", "assets/en.js"], css: ["assets/index.css"] }),
  chunk("assets/react.js"),
  chunk("assets/en.js", { facadeModuleId: "/app/src/i18n/locales/en.json" }),
  chunk("assets/LandingPage.js", { facadeModuleId: "/app/src/pages/LandingPage.jsx", imports: ["assets/shared.js"], css: ["assets/LandingPage.css"] }),
  chunk("assets/AdminStatistics.js", { facadeModuleId: "C:\\app\\src\\pages\\dashboard\\AdminStatistics.jsx", imports: ["assets/shared.js", "assets/vendor-charts.js"], dynamicImports: ["assets/html2canvas.js"], css: ["assets/AdminStatistics.css"] }),
  chunk("assets/shared.js"),
  chunk("assets/vendor-charts.js"),
  chunk("assets/html2canvas.js"),
  { type: "asset", fileName: "assets/index.css" },
].map((file) => [file.fileName, file]));

test("public build files: entry, its imports and public pages only", () => {
  assert.deepEqual([...publicBuildFiles(fakeBundle())].sort(), [
    "assets/LandingPage.css", "assets/LandingPage.js", "assets/en.js", "assets/index.css",
    "assets/index.js", "assets/react.js", "assets/shared.js",
  ]);
});

test("precache keeps public chunks and every non-JS/CSS file", async () => {
  const { plugin, manifestTransform } = precachePublicChunks();
  const entries = ["index.html", "favicon.png", "assets/index.js", "assets/AdminStatistics.js", "assets/AdminStatistics.css",
    "assets/vendor-charts.js", "assets/html2canvas.js", "assets/LandingPage.css", "assets/logo-AbC.png"].map((url) => ({ url, revision: "1", size: 1 }));
  // Sans graphe (plugin non exécuté) : rien n'est retiré.
  assert.equal((await manifestTransform(entries)).manifest.length, entries.length);
  plugin.generateBundle({}, fakeBundle());
  const kept = (await manifestTransform(entries)).manifest.map((entry) => entry.url);
  assert.deepEqual(kept, ["index.html", "favicon.png", "assets/index.js", "assets/LandingPage.css", "assets/logo-AbC.png"]);
});
