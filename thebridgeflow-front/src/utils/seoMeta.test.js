import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  absoluteUrl, brandedTitle, buildPageHead, canonicalUrl, createHeadManager, isNoindex, readHead, readHeadTag,
  seoPathKey, toPlainText, truncateText,
  HEAD_TAGS, NOINDEX_FOLLOW, SEO_DESCRIPTION_MAX, SERVER_JSONLD_SELECTOR, SITE_DEFAULT_HEAD,
} from "./seoMeta.js";

const ORIGIN = "https://9antra.tn";

test("canonical URL: origin + path, without query, hash or trailing slash", () => {
  assert.equal(canonicalUrl(ORIGIN, "/events"), "https://9antra.tn/events");
  assert.equal(canonicalUrl(ORIGIN, "/events/"), "https://9antra.tn/events");
  assert.equal(canonicalUrl(ORIGIN, "/formations/react//"), "https://9antra.tn/formations/react");
  assert.equal(canonicalUrl(ORIGIN, "/events?period=past#top"), "https://9antra.tn/events");
  assert.equal(canonicalUrl(`${ORIGIN}/`, "blog"), "https://9antra.tn/blog");
});

test("canonical URL of the home page keeps its single slash", () => {
  assert.equal(canonicalUrl(ORIGIN, "/"), "https://9antra.tn/");
  assert.equal(canonicalUrl(ORIGIN, ""), "https://9antra.tn/");
  assert.equal(canonicalUrl(ORIGIN, undefined), "https://9antra.tn/");
  assert.equal(canonicalUrl("http://localhost:5173", "/?ref=x"), "http://localhost:5173/");
});

test("short text is returned unchanged (whitespace collapsed)", () => {
  assert.equal(truncateText("Une courte description."), "Une courte description.");
  assert.equal(truncateText("  Ligne 1\n\n  Ligne 2  "), "Ligne 1 Ligne 2");
  assert.equal(truncateText(""), "");
  assert.equal(truncateText(null), "");
  assert.equal(truncateText(undefined), "");
});

test("long text is cut on a word boundary, ellipsis included in the limit", () => {
  const words = Array.from({ length: 3000 }, (_, i) => `mot${i % 10}`).join(" "); // ~15 000 caractères
  const result = truncateText(words);
  assert.ok(result.length <= SEO_DESCRIPTION_MAX, `length ${result.length}`);
  assert.ok(result.length >= SEO_DESCRIPTION_MAX - 6, `length ${result.length}`);
  assert.ok(result.endsWith("…"));
  assert.match(result.slice(0, -1), /mot\d$/); // dernier mot complet
});

test("a word ending exactly at the limit is kept", () => {
  const text = `${"a".repeat(9)} ${"b".repeat(9)} ccccc`; // 25 caractères
  assert.equal(truncateText(text, 20), `${"a".repeat(9)} ${"b".repeat(9)}…`);
});

test("trailing punctuation is dropped before the ellipsis", () => {
  assert.equal(truncateText("Formations, stages, PFE et plus encore", 22), "Formations, stages…");
});

test("a very long word is cut hard rather than losing most of the text", () => {
  const result = truncateText(`Lien https://example.com/${"x".repeat(300)}`, 50);
  assert.equal(result.length, 50);
  assert.ok(result.startsWith("Lien https://example.com/"));
});

test("Arabic text is cut on a word boundary too", () => {
  const text = "اكتشف برامج التكوين في 9antra.tn ".repeat(10);
  const result = truncateText(text, 60);
  assert.ok(result.length <= 60);
  assert.ok(result.endsWith("…"));
  assert.ok(!/\s…$/.test(result));
});

test("an emoji is never split in half", () => {
  const result = truncateText(`${"😀".repeat(40)}`, 21);
  assert.ok(!/[\uD800-\uDBFF]…$/.test(result));
});

test("markdown and HTML are reduced to plain text", () => {
  assert.equal(
    toPlainText("## Titre\n\nUn **texte** avec un [lien](https://9antra.tn) et `code`.\n- point 1\n- point 2\n> citation"),
    "Titre Un texte avec un lien et code. point 1 point 2 citation",
  );
  assert.equal(toPlainText("<p>Bonjour <strong>à tous</strong></p>"), "Bonjour à tous");
  assert.equal(toPlainText("Un *mot* important ![logo](/a.png)"), "Un mot important logo");
  assert.equal(toPlainText("snake_case et 3 * 4 = 12"), "snake_case et 3 * 4 = 12");
});

test("branded title: label cleaned, shortened, brand always kept", () => {
  assert.equal(brandedTitle("Page introuvable", "9antra.tn"), "Page introuvable — 9antra.tn");
  assert.equal(brandedTitle("Formation introuvable.", "9antra.tn"), "Formation introuvable — 9antra.tn");
  assert.equal(brandedTitle("Stage React", "9antra.tn", { separator: " | " }), "Stage React | 9antra.tn");
  const long = brandedTitle("Stage développeur full stack ".repeat(5), "9antra.tn", { separator: " | " });
  assert.ok(long.endsWith("… | 9antra.tn"));
  assert.ok(long.length <= 60 + " | 9antra.tn".length);
  assert.equal(brandedTitle("", "9antra.tn"), "9antra.tn");
  assert.equal(brandedTitle(undefined, "9antra.tn"), "9antra.tn");
});

test("absolute image URL for social networks", () => {
  assert.equal(absoluteUrl(ORIGIN, "/og-default.png"), "https://9antra.tn/og-default.png");
  assert.equal(absoluteUrl(ORIGIN, "images/a.png"), "https://9antra.tn/images/a.png");
  assert.equal(absoluteUrl(ORIGIN, "https://cdn.example.com/a.png"), "https://cdn.example.com/a.png");
  assert.equal(absoluteUrl(ORIGIN, "//cdn.example.com/a.png"), "https://cdn.example.com/a.png");
  assert.equal(absoluteUrl(ORIGIN, ""), "");
  assert.equal(absoluteUrl(ORIGIN, undefined), "");
});

test("noindex detection", () => {
  assert.equal(isNoindex(NOINDEX_FOLLOW), true);
  assert.equal(isNoindex("NOINDEX"), true);
  assert.equal(isNoindex("none"), true);
  assert.equal(isNoindex("index, follow"), false);
  assert.equal(isNoindex("noimageindex"), false);
  assert.equal(isNoindex(undefined), false);
});

/* ── En-tête servi par le serveur (SSI) et navigation dans l'application ────
   Document minimal (head, balises, attributs, sélecteurs « tag[attr="v"] ») :
   suffisant pour createHeadManager, sans dépendance de test supplémentaire. */
class FakeElement {
  constructor(tagName, attributes = {}, text = "") {
    this.tagName = tagName;
    this.attributes = new Map(Object.entries(attributes));
    this.textContent = text;
    this.parent = null;
  }

  getAttribute(name) { return this.attributes.has(name) ? this.attributes.get(name) : null; }

  setAttribute(name, value) { this.attributes.set(name, String(value)); }

  hasAttribute(name) { return this.attributes.has(name); }

  remove() { this.parent?.removeChild(this); }
}

function matchesSelector(element, selector) {
  const [, tagName, conditions = ""] = /^([a-z]+)((?:\[[^\]]+\])*)$/.exec(selector) ?? [];
  if (!tagName) throw new Error(`sélecteur non géré : ${selector}`);
  if (element.tagName !== tagName) return false;
  for (const [, name, value] of conditions.matchAll(/\[([\w:-]+)(?:="([^"]*)")?\]/g)) {
    if (!element.hasAttribute(name) || (value !== undefined && element.getAttribute(name) !== value)) return false;
  }
  return true;
}

const parseAttributes = (source) => Object.fromEntries(
  [...source.matchAll(/([\w:-]+)(?:="([^"]*)")?/g)].map(([, name, value = ""]) => [name, value]),
);

function fakeDocument(headHtml) {
  const children = [];
  const head = {
    children,
    appendChild(element) { element.parent = head; children.push(element); return element; },
    removeChild(element) {
      const index = children.indexOf(element);
      if (index >= 0) children.splice(index, 1);
      element.parent = null;
    },
    querySelectorAll: (selector) => children.filter((element) => matchesSelector(element, selector)),
    querySelector: (selector) => children.find((element) => matchesSelector(element, selector)) ?? null,
  };
  const doc = {
    head,
    createElement: (tagName) => new FakeElement(tagName),
    get title() { return head.querySelector("title")?.textContent ?? ""; },
    set title(value) {
      const element = head.querySelector("title") ?? head.appendChild(new FakeElement("title"));
      element.textContent = value;
    },
  };
  const pattern = /<(title|script)\b([^>]*)>([\s\S]*?)<\/\1>|<(meta|link)\b([^>]*?)\s*\/?>/g;
  for (const [, pairedTag, pairedAttributes, text, voidTag, voidAttributes] of headHtml.matchAll(pattern)) {
    head.appendChild(new FakeElement(pairedTag ?? voidTag, parseAttributes(pairedAttributes ?? voidAttributes), text ?? ""));
  }
  return doc;
}

// Nombre de balises gérées présentes, par nom (doublon = valeur > 1).
const managedCounts = (doc) => Object.fromEntries(Object.entries(HEAD_TAGS).map(([name, [tag, attr, key]]) => [
  name, doc.head.querySelectorAll(`${tag}[${attr}="${key}"]`).length,
]));
const assertNoDuplicates = (doc) => {
  for (const [name, total] of Object.entries(managedCounts(doc))) assert.ok(total <= 1, `${name} en double`);
  assert.equal(doc.head.querySelectorAll("title").length, 1);
};

const indexHtml = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const stubHtml = indexHtml.slice(
  indexHtml.indexOf('<!--# block name="seo_default" -->'),
  indexHtml.indexOf("<!--# endblock -->"),
);

// Fragment tel que le backend l'envoie pour /formations/devops (forme du
// contrat : utils/linkPreview.js renderHeadHtml).
const DEVOPS_HEAD = `<title>DevOps — 9antra.tn</title>
<meta name="description" content="Formation DevOps : Docker, Kubernetes et CI/CD." />
<link rel="canonical" href="https://9antra.tn/formations/devops" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="9antra.tn" />
<meta property="og:locale" content="fr_FR" />
<meta property="og:title" content="DevOps — 9antra.tn" />
<meta property="og:description" content="Formation DevOps : Docker, Kubernetes et CI/CD." />
<meta property="og:url" content="https://9antra.tn/formations/devops" />
<meta property="og:image" content="https://9antra.tn/images/formations/devops.webp" />
<meta property="og:image:alt" content="DevOps" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="DevOps — 9antra.tn" />
<meta name="twitter:description" content="Formation DevOps : Docker, Kubernetes et CI/CD." />
<meta name="twitter:image" content="https://9antra.tn/images/formations/devops.webp" />
<script type="application/ld+json" data-seo-jsonld data-path="/formations/devops">{"@context":"https://schema.org","@graph":[]}</script>
`;
const PAGE_HEAD_ONLY = '<meta charset="UTF-8" />\n<link rel="icon" type="image/png" href="/favicon.png" />\n';
const DEVOPS_PAGE = { title: "DevOps — 9antra.tn", description: "Formation DevOps : Docker, Kubernetes et CI/CD." };

test("SITE_DEFAULT_HEAD is exactly the seo_default block of index.html", () => {
  const doc = fakeDocument(stubHtml);
  assert.deepEqual(readHead(doc), { title: SITE_DEFAULT_HEAD.title, tags: { ...SITE_DEFAULT_HEAD.tags } });
});

test("path key matches the backend's cleaned data-path", () => {
  assert.equal(seoPathKey("/formations/devops"), "/formations/devops");
  assert.equal(seoPathKey("/Formations/DevOps/"), "/formations/devops");
  assert.equal(seoPathKey("/formations//devops?ref=x#top"), "/formations/devops");
  assert.equal(seoPathKey("/formations/d%C3%A9v"), "/formations/dév");
  assert.equal(seoPathKey("/formations/%E0%A4%A"), "/formations/%e0%a4%a");
  assert.equal(seoPathKey(""), "/");
  assert.equal(seoPathKey(undefined), "/");
  assert.equal(seoPathKey("/"), "/");
  assert.equal(seoPathKey("offers"), "/offers");
});

test("the server head is reused as is on its own URL (no duplicate, no change)", () => {
  const doc = fakeDocument(PAGE_HEAD_ONLY + DEVOPS_HEAD);
  const served = readHead(doc);
  const head = createHeadManager(doc);
  head.apply(DEVOPS_PAGE, { origin: "https://9antra.tn", pathname: "/formations/devops/" });
  assertNoDuplicates(doc);
  assert.deepEqual(readHead(doc), served);
  // Image de la formation et JSON-LD de la page gardés.
  assert.equal(readHeadTag(doc, HEAD_TAGS.ogImage), "https://9antra.tn/images/formations/devops.webp");
  assert.equal(doc.head.querySelectorAll(SERVER_JSONLD_SELECTOR).length, 1);
});

test("the server canonical is kept even when the browser URL differs in case or encoding", () => {
  const doc = fakeDocument(DEVOPS_HEAD);
  createHeadManager(doc).apply(DEVOPS_PAGE, { origin: "https://9antra.tn", pathname: "/Formations/devops" });
  assert.equal(readHeadTag(doc, HEAD_TAGS.canonical), "https://9antra.tn/formations/devops");
  assert.equal(readHeadTag(doc, HEAD_TAGS.ogUrl), "https://9antra.tn/formations/devops");
});

test("after client-side navigation, the stale server JSON-LD is removed and site defaults are the base", () => {
  const doc = fakeDocument(PAGE_HEAD_ONLY + DEVOPS_HEAD);
  const head = createHeadManager(doc);
  head.apply(DEVOPS_PAGE, { origin: "https://9antra.tn", pathname: "/formations/devops" });
  head.restore({ pathname: "/offers" });
  head.apply({ title: "Nos offres de stage | 9antra.tn", description: "Découvrez les offres." }, { origin: "https://9antra.tn", pathname: "/offers" });
  assertNoDuplicates(doc);
  assert.equal(doc.head.querySelectorAll(SERVER_JSONLD_SELECTOR).length, 0);
  assert.equal(doc.title, "Nos offres de stage | 9antra.tn");
  assert.deepEqual(readHead(doc).tags, {
    ...SITE_DEFAULT_HEAD.tags,
    description: "Découvrez les offres.",
    ogTitle: "Nos offres de stage | 9antra.tn",
    ogDescription: "Découvrez les offres.",
    twitterTitle: "Nos offres de stage | 9antra.tn",
    twitterDescription: "Découvrez les offres.",
    canonical: "https://9antra.tn/offers",
    ogUrl: "https://9antra.tn/offers",
  });
  // Retour sur la première adresse : JSON-LD retiré, en-tête recalculé (même canonique).
  head.apply(DEVOPS_PAGE, { origin: "https://9antra.tn", pathname: "/formations/devops" });
  assertNoDuplicates(doc);
  assert.equal(readHeadTag(doc, HEAD_TAGS.canonical), "https://9antra.tn/formations/devops");
  assert.equal(readHeadTag(doc, HEAD_TAGS.ogImage), SITE_DEFAULT_HEAD.tags.ogImage);
});

test("a server noindex stays on its page and never leaks to the next one", () => {
  const served = `<title>Formation introuvable — 9antra.tn</title>
<meta name="description" content="${SITE_DEFAULT_HEAD.tags.description}" />
<meta name="robots" content="noindex, follow" />
<meta property="og:title" content="Formation introuvable — 9antra.tn" />
<script type="application/ld+json" data-seo-jsonld data-path="/formations/inconnue">{}</script>`;
  const doc = fakeDocument(served);
  const head = createHeadManager(doc);
  head.apply({ title: "Formation introuvable — 9antra.tn" }, { origin: "https://9antra.tn", pathname: "/formations/inconnue" });
  assert.equal(readHeadTag(doc, HEAD_TAGS.robots), NOINDEX_FOLLOW);
  assert.equal(readHeadTag(doc, HEAD_TAGS.canonical), null);
  assert.equal(readHeadTag(doc, HEAD_TAGS.ogUrl), null);
  head.restore({ pathname: "/formations" });
  head.apply({ title: "Nos formations | 9antra.tn" }, { origin: "https://9antra.tn", pathname: "/formations" });
  assertNoDuplicates(doc);
  assert.equal(readHeadTag(doc, HEAD_TAGS.robots), null);
  assert.equal(readHeadTag(doc, HEAD_TAGS.canonical), "https://9antra.tn/formations");
});

test("a page noindex removes the canonical, also on a server head", () => {
  const doc = fakeDocument(DEVOPS_HEAD);
  createHeadManager(doc).apply({ ...DEVOPS_PAGE, robots: NOINDEX_FOLLOW }, { origin: "https://9antra.tn", pathname: "/formations/devops" });
  assert.equal(readHeadTag(doc, HEAD_TAGS.robots), NOINDEX_FOLLOW);
  assert.equal(readHeadTag(doc, HEAD_TAGS.canonical), null);
  assert.equal(readHeadTag(doc, HEAD_TAGS.ogUrl), null);
  assertNoDuplicates(doc);
});

test("with the default block (backend down, development) tags are reused and restored", () => {
  const doc = fakeDocument(PAGE_HEAD_ONLY + stubHtml);
  const head = createHeadManager(doc);
  head.apply({ title: "Connexion — 9antra.tn", robots: NOINDEX_FOLLOW }, { origin: "http://localhost:5173", pathname: "/login" });
  assertNoDuplicates(doc);
  assert.equal(doc.title, "Connexion — 9antra.tn");
  assert.equal(readHeadTag(doc, HEAD_TAGS.robots), NOINDEX_FOLLOW);
  assert.equal(readHeadTag(doc, HEAD_TAGS.canonical), null);
  head.restore({ pathname: "/" });
  assert.deepEqual(readHead(doc), { title: SITE_DEFAULT_HEAD.title, tags: { ...SITE_DEFAULT_HEAD.tags } });
  head.apply({ title: SITE_DEFAULT_HEAD.title }, { origin: "http://localhost:5173", pathname: "/" });
  assert.equal(readHeadTag(doc, HEAD_TAGS.robots), null);
  assert.equal(readHeadTag(doc, HEAD_TAGS.canonical), "http://localhost:5173/");
  // JSON-LD commun du bloc par défaut : jamais retiré.
  assert.equal(doc.head.querySelectorAll("script[data-seo-jsonld-default]").length, 1);
  assertNoDuplicates(doc);
});

test("restoring on the server URL brings the server head back", () => {
  const doc = fakeDocument(DEVOPS_HEAD);
  const served = readHead(doc);
  const head = createHeadManager(doc);
  head.apply({ title: "DevOps — 9antra.tn (2)", description: "Autre texte." }, { origin: "https://9antra.tn", pathname: "/formations/devops" });
  assert.equal(doc.title, "DevOps — 9antra.tn (2)");
  head.restore({ pathname: "/formations/devops" });
  assert.deepEqual(readHead(doc), served);
});

test("duplicated tags already in <head> are reduced to one", () => {
  const doc = fakeDocument(`${DEVOPS_HEAD}<meta name="description" content="doublon" /><link rel="canonical" href="https://9antra.tn/x" />`);
  createHeadManager(doc).apply(DEVOPS_PAGE, { origin: "https://9antra.tn", pathname: "/formations/devops" });
  assertNoDuplicates(doc);
  assert.equal(readHeadTag(doc, HEAD_TAGS.description), DEVOPS_PAGE.description);
});

test("page head: explicit canonical path, page image, data not loaded yet", () => {
  const base = { title: "Base", tags: { ...SITE_DEFAULT_HEAD.tags, canonical: "https://9antra.tn/conditions", ogUrl: "https://9antra.tn/conditions" } };
  const withPath = buildPageHead(base, { title: "CGU — 9antra.tn", canonicalPath: "/cgu" }, { origin: "https://9antra.tn", pathname: "/conditions", fromServer: true });
  assert.equal(withPath.tags.canonical, "https://9antra.tn/cgu");
  assert.equal(withPath.tags.ogUrl, "https://9antra.tn/cgu");

  const withImage = buildPageHead(SITE_DEFAULT_HEAD, { title: "Article", image: "/api/images/news/1" }, { origin: "https://9antra.tn", pathname: "/blog/1" });
  assert.equal(withImage.tags.ogImage, "https://9antra.tn/api/images/news/1");
  assert.equal(withImage.tags.twitterImage, "https://9antra.tn/api/images/news/1");
  assert.equal(withImage.tags.ogImageAlt, "Article");
  assert.equal(withImage.tags.ogImageWidth, null);
  assert.equal(withImage.tags.ogImageHeight, null);

  const loading = buildPageHead(base, {}, { origin: "https://9antra.tn", pathname: "/conditions", fromServer: true });
  assert.equal(loading.title, "Base");
  assert.equal(loading.tags.description, SITE_DEFAULT_HEAD.tags.description);
  assert.equal(loading.tags.canonical, "https://9antra.tn/conditions");
  assert.equal(loading.tags.twitterCard, "summary_large_image");

  const long = buildPageHead(SITE_DEFAULT_HEAD, { description: "mot ".repeat(100) }, { origin: "https://9antra.tn", pathname: "/" });
  assert.ok(long.tags.description.length <= SEO_DESCRIPTION_MAX);
  assert.equal(long.tags.ogDescription, long.tags.description);
});
