import test from "node:test";
import assert from "node:assert/strict";
import {
  STATIC_SITEMAP_PATHS, SITEMAP_CACHE_TTL_MS, buildSitemapXml, createTtlCache, escapeXml, toSitemapDate,
} from "../utils/sitemap.js";

const locs = (xml) => [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((match) => match[1]);

test("static paths cover the public routes of the front", () => {
  for (const path of [
    "/", "/formations", "/offers", "/tarifs", "/blog", "/guides", "/aide", "/mentions-legales",
    "/confidentialite", "/cgu", "/pack-pfe", "/summer-camp", "/events", "/about", "/contact",
    "/testimonials", "/ceremonie", "/ceremonie/archives",
  ]) {
    assert.ok(STATIC_SITEMAP_PATHS.includes(path), `${path} missing`);
  }
  assert.equal(new Set(STATIC_SITEMAP_PATHS).size, STATIC_SITEMAP_PATHS.length);
  assert.equal(STATIC_SITEMAP_PATHS.every((path) => path.startsWith("/")), true);
  assert.equal(SITEMAP_CACHE_TTL_MS, 10 * 60 * 1000);
});

test("builds a valid urlset with static and dynamic entries", () => {
  const xml = buildSitemapXml({
    siteUrl: "https://9antra.tn/",
    staticPaths: ["/", "/offers"],
    formations: [{ slug: "react-js", updatedAt: new Date("2026-03-04T10:00:00Z") }],
    offers: [{ _id: "6650f0f0f0f0f0f0f0f0f0f1", updatedAt: "2026-05-06T23:59:00Z" }],
    events: [{ _id: "6650f0f0f0f0f0f0f0f0f0f2" }],
    news: [{ _id: "6650f0f0f0f0f0f0f0f0f0f3", updatedAt: new Date("2026-07-08T00:00:00Z") }],
  });

  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">\n/);
  assert.match(xml, /<\/urlset>\n$/);
  assert.deepEqual(locs(xml), [
    "https://9antra.tn/",
    "https://9antra.tn/offers",
    "https://9antra.tn/formations/react-js",
    "https://9antra.tn/offers/6650f0f0f0f0f0f0f0f0f0f1",
    "https://9antra.tn/events/6650f0f0f0f0f0f0f0f0f0f2",
    "https://9antra.tn/blog/6650f0f0f0f0f0f0f0f0f0f3",
  ]);
  assert.match(xml, /formations\/react-js<\/loc><lastmod>2026-03-04T10:00:00Z<\/lastmod>/);
  assert.match(xml, /offers\/6650f0f0f0f0f0f0f0f0f0f1<\/loc><lastmod>2026-05-06T23:59:00Z<\/lastmod>/);
  // Pas de updatedAt : pas de <lastmod>.
  assert.match(xml, /events\/6650f0f0f0f0f0f0f0f0f0f2<\/loc><\/url>/);
  assert.match(xml, /blog\/6650f0f0f0f0f0f0f0f0f0f3<\/loc><lastmod>2026-07-08T00:00:00Z<\/lastmod>/);
});

test("uses the real static paths by default", () => {
  const xml = buildSitemapXml({ siteUrl: "https://9antra.tn" });
  assert.deepEqual(locs(xml), STATIC_SITEMAP_PATHS.map((path) => `https://9antra.tn${path}`));
});

test("escapes and encodes every loc, skips documents without key", () => {
  const xml = buildSitemapXml({
    siteUrl: "https://example.test/?a=1&b=<2>",
    staticPaths: ["/cgu"],
    formations: [{ slug: "dév & <web>" }, { slug: "" }, { slug: 42 }, {}],
    offers: [{}, null],
    events: undefined,
    news: [{ id: "abc" }],
  });
  assert.equal(xml.includes("&b=<2>"), false);
  assert.ok(xml.includes("<loc>https://example.test/?a=1&amp;b=&lt;2&gt;/cgu</loc>"));
  assert.ok(xml.includes("/formations/d%C3%A9v%20%26%20%3Cweb%3E</loc>"));
  assert.equal(locs(xml).length, 3);
});

test("escapeXml and toSitemapDate", () => {
  assert.equal(escapeXml(`a&b<c>"d"'e'`), "a&amp;b&lt;c&gt;&quot;d&quot;&apos;e&apos;");
  assert.equal(toSitemapDate(new Date("2026-01-02T03:04:05.678Z")), "2026-01-02T03:04:05Z");
  assert.equal(toSitemapDate("2026-12-31T00:00:00.000Z"), "2026-12-31T00:00:00Z");
  assert.equal(toSitemapDate("not a date"), "");
  assert.equal(toSitemapDate(null), "");
  assert.equal(toSitemapDate(undefined), "");
});

test("createTtlCache caches for the TTL and shares concurrent loads", async () => {
  let clock = 0;
  let loads = 0;
  const cache = createTtlCache(async () => `v${++loads}`, { ttlMs: 1000, now: () => clock });

  const [a, b] = await Promise.all([cache.get(), cache.get()]);
  assert.equal(a, "v1");
  assert.equal(b, "v1");
  assert.equal(loads, 1);

  clock = 999;
  assert.equal(await cache.get(), "v1");
  clock = 1000;
  assert.equal(await cache.get(), "v2");
  assert.equal(loads, 2);

  cache.clear();
  assert.equal(await cache.get(), "v3");
});

test("createTtlCache never caches a failure and serves the stale value", async () => {
  let clock = 0;
  let fail = true;
  const staleErrors = [];
  const cache = createTtlCache(async () => {
    if (fail) throw new Error("db down");
    return "fresh";
  }, { ttlMs: 10, now: () => clock, onStaleError: (error) => staleErrors.push(error.message) });

  await assert.rejects(cache.get(), /db down/);
  fail = false;
  assert.equal(await cache.get(), "fresh");

  clock = 50;
  fail = true;
  assert.equal(await cache.get(), "fresh");
  assert.deepEqual(staleErrors, ["db down"]);
});
