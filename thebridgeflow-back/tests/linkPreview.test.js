import test from "node:test";
import assert from "node:assert/strict";
import {
  STATIC_ROUTES,
  cleanPath,
  contentImage,
  decodeDataImage,
  defaultImage,
  formationImage,
  imageTag,
  matchSeoRoute,
  pageUrl,
  renderDocumentHtml,
  renderHeadHtml,
  siteUrlFromEnv,
} from "../utils/linkPreview.js";
import { storedImageUrl } from "../utils/storedImage.js";
import { STATIC_SITEMAP_PATHS } from "../utils/sitemap.js";

const SITE = "https://9antra.tn";
const ID = "64b000000000000000000001";
// PNG 1×1 réel (en-tête IHDR lisible par imageSize).
const PNG_1X1 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

test("cleanPath keeps only a normalized, decoded path", () => {
  assert.equal(cleanPath("/formations/devops?utm_source=whatsapp#top"), "/formations/devops");
  assert.equal(cleanPath("//formations//devops/"), "/formations/devops");
  assert.equal(cleanPath("https://9antra.tn/blog/abc?x=1"), "/blog/abc");
  assert.equal(cleanPath("/"), "/");
  assert.equal(cleanPath(""), "/");
  assert.equal(cleanPath(undefined), "/");
  assert.equal(cleanPath("formations"), "/formations");
  assert.equal(cleanPath("/r%C3%A9sum%C3%A9"), "/résumé");
  assert.equal(cleanPath("/bad%E0%A4%A"), "/bad%E0%A4%A");
  assert.equal(cleanPath(`/${"a".repeat(400)}`).length, 300);
});

test("siteUrlFromEnv and pageUrl build absolute, encoded addresses", () => {
  assert.equal(siteUrlFromEnv({}), SITE);
  assert.equal(siteUrlFromEnv({ CLIENT_URL: " http://localhost:5173/ " }), "http://localhost:5173");
  assert.equal(pageUrl(`${SITE}/`, "/formations/devops"), `${SITE}/formations/devops`);
  assert.equal(pageUrl(SITE, "/résumé x"), `${SITE}/r%C3%A9sum%C3%A9%20x`);
  assert.equal(pageUrl(SITE, ""), `${SITE}/`);
});

test("routes: every public page of the sitemap is a known static route", () => {
  for (const path of STATIC_SITEMAP_PATHS) {
    const route = matchSeoRoute(path);
    assert.ok(STATIC_ROUTES[path], `${path} missing from STATIC_ROUTES`);
    assert.equal(route.staticPath, path);
    assert.equal(route.private, undefined);
  }
});

test("routes: static pages are case-insensitive, aliases point to their target", () => {
  assert.deepEqual(matchSeoRoute("/Pack-PFE/"), { kind: "pfePack", staticPath: "/pack-pfe", path: "/Pack-PFE" });
  assert.deepEqual(matchSeoRoute("/conditions"), { kind: "terms", staticPath: "/cgu", alias: true, path: "/conditions" });
  assert.deepEqual(matchSeoRoute("/faq"), { kind: "home", staticPath: "/", alias: true, path: "/faq" });
  assert.deepEqual(matchSeoRoute("/offres"), { kind: "offers", staticPath: "/offers", alias: true, path: "/offres" });
  assert.deepEqual(matchSeoRoute("/ceremonie/archives"), { kind: "ceremonyArchives", staticPath: "/ceremonie/archives", path: "/ceremonie/archives" });
  assert.deepEqual(matchSeoRoute("/hackathon/register"), { kind: "hackathonRegister", staticPath: "/hackathon/register", path: "/hackathon/register" });
  assert.deepEqual(matchSeoRoute("/hackathon"), { kind: "hackathonRegister", staticPath: "/hackathon", path: "/hackathon" });
  assert.deepEqual(matchSeoRoute("/opendoor"), { kind: "openDoorRegistration", staticPath: "/opendoor", path: "/opendoor" });
  assert.deepEqual(matchSeoRoute("/index.html"), { kind: "default", path: "/index.html" });
});

test("routes: detail pages keep their parameter exactly", () => {
  assert.deepEqual(matchSeoRoute("/formations/DevOps"), { kind: "formation", param: "DevOps", path: "/formations/DevOps" });
  assert.deepEqual(matchSeoRoute("/offers/6a33ed77e84724e51eb60782"), { kind: "offer", param: "6a33ed77e84724e51eb60782", path: "/offers/6a33ed77e84724e51eb60782" });
  assert.equal(matchSeoRoute("/events/abc").kind, "event");
  assert.equal(matchSeoRoute("/blog/abc").kind, "news");
  assert.equal(matchSeoRoute("/ceremonie/abc").kind, "ceremonyProject");
  assert.deepEqual(matchSeoRoute("/ceremonie/archives/2025"), { kind: "ceremonyEdition", param: "2025", path: "/ceremonie/archives/2025" });
  assert.equal(matchSeoRoute("/presentations-pfe/abc").kind, "presentation");
  assert.equal(matchSeoRoute("/rapports-stage-pfe/abc").kind, "report");
  assert.equal(matchSeoRoute("/formations/devops/extra").kind, "notFound");
});

test("routes: account pages are private, secrets never kept in the route", () => {
  for (const path of ["/login", "/register", "/forgot-password", "/verify-email", "/preview/event-feedback", "/events/abc/session", "/dashboard/admin", "/dashboard/student/offers/1"]) {
    const route = matchSeoRoute(path);
    assert.equal(route.private, true, path);
    assert.equal(route.template, undefined, path);
  }
  const reset = matchSeoRoute("/reset-password/SECRET-TOKEN");
  assert.deepEqual(reset, { kind: "resetPassword", private: true, template: "/reset-password/:token", path: "/reset-password/:token" });
  assert.doesNotMatch(JSON.stringify(matchSeoRoute("/verify-email/someone@example.com")), /someone/);
  assert.doesNotMatch(JSON.stringify(matchSeoRoute("/newsletter/unsubscribe/SECRET")), /SECRET/);
  assert.equal(matchSeoRoute("/dashboard/other").kind, "notFound");
  assert.equal(matchSeoRoute("/nope").kind, "notFound");
});

test("decodeDataImage only accepts real image data URLs", () => {
  const png = decodeDataImage("data:image/png;base64,iVBORw0KGgo=");
  assert.equal(png.contentType, "image/png");
  assert.ok(png.buffer.length > 0);
  assert.equal(decodeDataImage("data:image/jpg;base64,/9j/4AAQ").contentType, "image/jpeg");
  assert.equal(decodeDataImage("data:text/html;base64,PGgxPg=="), null);
  assert.equal(decodeDataImage("https://x.y/a.png"), null);
  assert.equal(decodeDataImage(undefined), null);
});

test("content images: stored base64, Drive, site paths, https, nothing else", () => {
  const news = contentImage({ siteUrl: SITE, value: PNG_1X1, kind: "news", id: ID, alt: "A" });
  assert.deepEqual(news, { url: `${SITE}${storedImageUrl("news", ID, PNG_1X1)}`, alt: "A", width: 1, height: 1 });
  assert.match(contentImage({ siteUrl: SITE, value: PNG_1X1, kind: "work", id: ID }).url, /\/api\/images\/work\/64b0+1\?v=[a-f0-9]{12}$/);
  assert.equal(contentImage({ siteUrl: SITE, value: PNG_1X1, kind: "event", id: ID }).url, `${SITE}/api/link-preview/image/event/${ID}`);
  assert.equal(contentImage({ siteUrl: SITE, value: PNG_1X1, kind: "news", id: "" }), null);
  assert.equal(contentImage({ siteUrl: SITE, value: "https://drive.google.com/file/d/1PViqN6P8klwrnL05c7PiA6abdazIaEIK/view" }).url, `${SITE}/api/drive-thumbnail/1PViqN6P8klwrnL05c7PiA6abdazIaEIK`);
  assert.equal(contentImage({ siteUrl: SITE, value: "https://drive.google.com/thumbnail?id=1PViqN6P8klwrnL05c7PiA6abdazIaEIK&sz=w1000" }).url, `${SITE}/api/drive-thumbnail/1PViqN6P8klwrnL05c7PiA6abdazIaEIK`);
  assert.equal(contentImage({ siteUrl: SITE, value: "/images/news-thumbs/a.jpg" }).url, `${SITE}/images/news-thumbs/a.jpg`);
  assert.equal(contentImage({ siteUrl: SITE, value: "https://cdn.example.com/a.jpg" }).url, "https://cdn.example.com/a.jpg");
  for (const value of ["", null, "//evil.example/a.jpg", "http://insecure.example/a.jpg", "javascript:alert(1)", "/a\" onerror=\"x", "data:image/svg+xml;base64,PHN2Zz4="]) {
    assert.equal(contentImage({ siteUrl: SITE, value, kind: "news", id: ID }), null, String(value));
  }
});

test("formation image: static illustration for the known slugs, else its own image", () => {
  assert.deepEqual(formationImage({ siteUrl: SITE, formation: { slug: "devops" }, alt: "DevOps" }), {
    url: `${SITE}/images/formations/devops.webp`, alt: "DevOps", width: 800, height: 500,
  });
  assert.equal(
    formationImage({ siteUrl: SITE, formation: { slug: "new", image: "", trailerThumbnail: "https://drive.google.com/thumbnail?id=1PViqN6P8klwrnL05c7PiA6abdazIaEIK" } }).url,
    `${SITE}/api/drive-thumbnail/1PViqN6P8klwrnL05c7PiA6abdazIaEIK`,
  );
  assert.equal(formationImage({ siteUrl: SITE, formation: { slug: "new" } }), null);
  assert.deepEqual(defaultImage(SITE), { url: `${SITE}/og-default.png`, alt: "Logo The Bridge et 9antra.tn : formations, stages et encadrement PFE", width: 1200, height: 630, isDefault: true });
});

test("imageTag escapes and sets dimensions only when known", () => {
  assert.equal(imageTag({ url: "https://x.y/a.png?a=1&b=2", alt: `"<x>"`, width: 10, height: 20 }), `<img src="https://x.y/a.png?a=1&amp;b=2" alt="&quot;&lt;x&gt;&quot;" width="10" height="20" loading="lazy" />`);
  assert.equal(imageTag({ url: "https://x.y/a.png" }, { loading: "eager" }), `<img src="https://x.y/a.png" alt="" loading="eager" />`);
  assert.equal(imageTag(null), "");
});

const page = (overrides = {}) => ({
  title: `DevOps "Docker" <script> — 9antra.tn`,
  description: "Pipelines & conteneurs",
  robots: "",
  canonicalPath: "/formations/devops",
  ogType: "website",
  image: null,
  jsonLd: { "@context": "https://schema.org", "@graph": [{ "@type": "Thing", name: "</script><script>alert(1)</script>" }] },
  jsonLdPath: "/formations/devops",
  main: "<h1>Main</h1>",
  ...overrides,
});

const tagsOf = (html) => html.trim().split("\n").map((line) => /^<(\w+)\s*(?:(name|property|rel|type)="([^"]+)")?/.exec(line)?.slice(1).filter(Boolean).join(" "));

test("head fragment: exactly the expected elements, escaped, default image sized", () => {
  const html = renderHeadHtml(page(), { siteUrl: SITE });
  assert.deepEqual(tagsOf(html), [
    "title", "meta name description", "link rel canonical",
    "meta property og:type", "meta property og:site_name", "meta property og:locale", "meta property og:title", "meta property og:description", "meta property og:url",
    "meta property og:image", "meta property og:image:alt", "meta property og:image:width", "meta property og:image:height",
    "meta name twitter:card", "meta name twitter:title", "meta name twitter:description", "meta name twitter:image",
    "script type application/ld+json",
  ]);
  assert.match(html, /<title>DevOps &quot;Docker&quot; &lt;script&gt; — 9antra\.tn<\/title>/);
  assert.match(html, /<meta name="description" content="Pipelines &amp; conteneurs" \/>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/9antra\.tn\/formations\/devops" \/>/);
  assert.match(html, /<meta property="og:site_name" content="9antra\.tn" \/>/);
  assert.match(html, /<meta property="og:image" content="https:\/\/9antra\.tn\/og-default\.png" \/>/);
  assert.match(html, /<meta property="og:image:width" content="1200" \/>/);
  assert.match(html, /<script type="application\/ld\+json" data-seo-jsonld data-path="\/formations\/devops">/);
  // Une seule balise </script> : la donnée ne peut pas sortir du bloc JSON-LD.
  assert.equal(html.match(/<\/script>/g).length, 1);
  assert.equal(html.match(/<script/g).length, 1);
  assert.doesNotMatch(html, /TheBridgeFlow/);
});

test("head fragment: noindex pages have robots and no canonical or og:url", () => {
  const html = renderHeadHtml(page({ robots: "noindex, follow" }), { siteUrl: SITE });
  assert.match(html, /<meta name="robots" content="noindex, follow" \/>/);
  assert.doesNotMatch(html, /canonical|og:url/);
});

test("head fragment: entity image without default dimensions, og:type article", () => {
  const html = renderHeadHtml(page({ ogType: "article", image: { url: `${SITE}/api/images/news/${ID}?v=abc&x=1`, alt: "Photo" } }), { siteUrl: SITE });
  assert.match(html, /<meta property="og:type" content="article" \/>/);
  assert.match(html, /<meta property="og:image" content="https:\/\/9antra\.tn\/api\/images\/news\/64b0+1\?v=abc&amp;x=1" \/>/);
  assert.match(html, /<meta name="twitter:image" content="https:\/\/9antra\.tn\/api\/images\/news\/64b0+1\?v=abc&amp;x=1" \/>/);
  assert.match(html, /<meta property="og:image:alt" content="Photo" \/>/);
  assert.doesNotMatch(html, /og:image:width/);
});

test("crawler document: head, icons, logo, navigation, main and footer", () => {
  const html = renderDocumentHtml(page(), { siteUrl: SITE });
  assert.match(html, /^<!doctype html>\n<html lang="fr">\n<head>\n<meta charset="utf-8" \/>/);
  assert.ok(html.includes(renderHeadHtml(page(), { siteUrl: SITE })));
  assert.match(html, /<link rel="icon" type="image\/png" href="https:\/\/9antra\.tn\/favicon\.png" \/>/);
  assert.match(html, /<link rel="apple-touch-icon" href="https:\/\/9antra\.tn\/pwa-192x192\.png" \/>/);
  assert.match(html, /<img src="https:\/\/9antra\.tn\/pwa-512x512\.png" alt="9antra\.tn" width="512" height="512" loading="eager" \/>/);
  assert.match(html, /<main id="main-content">\n<h1>Main<\/h1>\n<\/main>/);
  for (const path of ["/pack-pfe", "/summer-camp", "/offers", "/formations", "/events", "/tarifs", "/testimonials", "/blog", "/about", "/contact", "/presentations-pfe", "/rapports-stage-pfe", "/guides", "/aide", "/mentions-legales", "/confidentialite", "/cgu"]) {
    assert.ok(html.includes(`href="${SITE}${path}"`), path);
  }
  assert.match(html, /<a href="tel:\+21658840064">\+216 58 840 064<\/a>/);
  assert.match(html, /<a href="mailto:contact@9antra\.tn">contact@9antra\.tn<\/a>/);
  assert.match(html, /© 2026 9antra\.tn\. Tous droits réservés\./);
  assert.match(html, /<\/html>\n$/);
});
