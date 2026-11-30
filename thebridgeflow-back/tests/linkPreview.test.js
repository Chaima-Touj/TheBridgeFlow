import test from "node:test";
import assert from "node:assert/strict";
import {
  STATIC_PAGES,
  brandedPreviewTitle,
  cleanPath,
  decodeDataImage,
  matchPreviewRoute,
  previewImageUrl,
  previewText,
  renderPreviewHtml,
} from "../utils/linkPreview.js";

const SITE = "https://9antra.tn";

test("cleanPath keeps only a normalized path", () => {
  assert.equal(cleanPath("/formations/devops?utm_source=whatsapp#top"), "/formations/devops");
  assert.equal(cleanPath("//formations//devops/"), "/formations/devops");
  assert.equal(cleanPath("https://9antra.tn/blog/abc?x=1"), "/blog/abc");
  assert.equal(cleanPath("/"), "/");
  assert.equal(cleanPath(""), "/");
  assert.equal(cleanPath("/r%C3%A9sum%C3%A9"), "/résumé");
  assert.equal(cleanPath("/bad%E0%A4%A"), "/bad%E0%A4%A");
});

test("routes: static pages and detail pages", () => {
  assert.deepEqual(matchPreviewRoute("/pack-pfe"), { kind: "static", path: "/pack-pfe" });
  assert.deepEqual(matchPreviewRoute("/Pack-PFE/"), { kind: "static", path: "/pack-pfe" });
  assert.deepEqual(matchPreviewRoute("/conditions"), { kind: "static", path: "/cgu" });
  assert.deepEqual(matchPreviewRoute("/formations/devops"), { kind: "formation", param: "devops" });
  assert.deepEqual(matchPreviewRoute("/offers/6a33ed77e84724e51eb60782"), { kind: "offer", param: "6a33ed77e84724e51eb60782" });
  assert.deepEqual(matchPreviewRoute("/events/abc"), { kind: "event", param: "abc" });
  assert.deepEqual(matchPreviewRoute("/blog/abc"), { kind: "news", param: "abc" });
  assert.deepEqual(matchPreviewRoute("/ceremonie/abc"), { kind: "ceremony", param: "abc" });
  assert.deepEqual(matchPreviewRoute("/ceremonie/archives"), { kind: "static", path: "/ceremonie" });
  assert.deepEqual(matchPreviewRoute("/dashboard/admin"), { kind: "none" });
  for (const page of Object.values(STATIC_PAGES)) {
    assert.ok(page.title.includes("9antra.tn") && page.description.length >= 80 && page.description.length <= 160, page.title);
  }
});

test("previewText strips markup and cuts on a word", () => {
  assert.equal(previewText("**Gras** et <b>html</b> [lien](https://x.y)"), "Gras et html lien");
  const long = "mot ".repeat(80);
  const cut = previewText(long, 50);
  assert.ok(cut.length <= 50 && cut.endsWith("…") && !cut.includes("  "), cut);
  assert.equal(previewText(""), "");
});

test("image URL: base64, Google Drive, site path, https, default", () => {
  const id = "64b000000000000000000001";
  assert.equal(previewImageUrl({ siteUrl: SITE, image: "data:image/png;base64,iVBORw0KGgo=", kind: "news", id }), `${SITE}/api/link-preview/image/news/${id}`);
  assert.equal(previewImageUrl({ siteUrl: SITE, image: "https://drive.google.com/file/d/1PViqN6P8klwrnL05c7PiA6abdazIaEIK/view", kind: "event", id }), `${SITE}/api/drive-thumbnail/1PViqN6P8klwrnL05c7PiA6abdazIaEIK`);
  assert.equal(previewImageUrl({ siteUrl: SITE, image: "https://drive.google.com/thumbnail?id=1PViqN6P8klwrnL05c7PiA6abdazIaEIK&sz=w1000" }), `${SITE}/api/drive-thumbnail/1PViqN6P8klwrnL05c7PiA6abdazIaEIK`);
  assert.equal(previewImageUrl({ siteUrl: SITE, image: "/images/news-thumbs/a.jpg" }), `${SITE}/images/news-thumbs/a.jpg`);
  assert.equal(previewImageUrl({ siteUrl: SITE, image: "https://cdn.example.com/a.jpg" }), "https://cdn.example.com/a.jpg");
  assert.equal(previewImageUrl({ siteUrl: SITE, image: "" }), `${SITE}/og-default.png`);
  assert.equal(previewImageUrl({ siteUrl: SITE, image: "//evil.example/a.jpg" }), `${SITE}/og-default.png`);
  assert.equal(previewImageUrl({ siteUrl: SITE, image: "http://insecure.example/a.jpg" }), `${SITE}/og-default.png`);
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

test("preview HTML has escaped Open Graph and Twitter tags", () => {
  const html = renderPreviewHtml({
    siteUrl: SITE,
    path: "/formations/devops?utm=1",
    title: `DevOps "Docker" <script>`,
    description: "Pipelines & conteneurs",
    image: `${SITE}/api/drive-thumbnail/abc`,
  });
  assert.match(html, /<meta property="og:title" content="DevOps &quot;Docker&quot; &lt;script&gt;" \/>/);
  assert.match(html, /<meta property="og:description" content="Pipelines &amp; conteneurs" \/>/);
  assert.match(html, /<meta property="og:url" content="https:\/\/9antra\.tn\/formations\/devops" \/>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/9antra\.tn\/formations\/devops" \/>/);
  assert.match(html, /<meta property="og:image" content="https:\/\/9antra\.tn\/api\/drive-thumbnail\/abc" \/>/);
  assert.match(html, /<meta name="twitter:card" content="summary_large_image" \/>/);
  assert.doesNotMatch(html, /<script>/);
});

test("branded title stays short and always names the site", () => {
  assert.equal(brandedPreviewTitle("DevOps"), "DevOps — 9antra.tn");
  const long = brandedPreviewTitle("READWAVE AI (PLATEFORME LITTÉRAIRE GAMIFIÉE & MOTEUR DE RECOMMANDATION D'INTENTIONS)");
  assert.ok(long.length <= 72 && long.endsWith("— 9antra.tn"), long);
  assert.equal(brandedPreviewTitle(""), STATIC_PAGES["/"].title);
});
