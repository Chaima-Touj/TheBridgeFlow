import test from "node:test";
import assert from "node:assert/strict";
import {
  absoluteUrl, brandedTitle, canonicalUrl, isNoindex, toPlainText, truncateText,
  NOINDEX_FOLLOW, SEO_DESCRIPTION_MAX,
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
