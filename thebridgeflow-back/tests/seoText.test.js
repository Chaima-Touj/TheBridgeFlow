import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  SEO_DESCRIPTION_MAX, brandedTitle, escapeHtml, formatDateFr, formatTimeFr, isSafeContentUrl, isoDateTime,
  jsonForScript, pageDescription, toPlainText, truncateForSEO, truncateText, tunisDateTime,
} from "../utils/seoText.js";

// Copie de thebridgeflow-front/src/utils/seoMeta.js : comparée quand le dépôt du front est présent.
const FRONT_SEO_META = fileURLToPath(new URL("../../thebridgeflow-front/src/utils/seoMeta.js", import.meta.url));

const SAMPLES = [
  "",
  "Texte court.",
  "**Gras**, *italique* et `code` avec [lien](https://x.y) et ![image](https://x.y/a.png)",
  "## Titre\n\n- un\n- deux\n> citation\n1. premier",
  "<p>HTML <b>gras</b></p> & </script>",
  "📣🔐 Free Workshop - Cybersecurity: Protect Systems, Build a Safer Future!\n⏱️ Duration: 2 hours\nSaturday, October 31, 2026 at 10:00 a.m.\nLocation : FIQR Coworking Space & Training center\nhttps://maps.app.goo.gl/R4JBunHzfqFemjNX9",
  `${"mot ".repeat(60)}fin`,
  `${"a".repeat(200)}`,
  `${"Phrase complète avec ponctuation, ".repeat(6)}— suite… et fin.`,
  `${"x".repeat(153)} 😀😀 fin`,
  "THREATSENTRY (SIEM MULTI-LOCATAIRE LÉGER POUR LES ENTREPRISES MID-MARKET)",
  "Formation introuvable.",
];

test("text helpers: plain text and word-boundary truncation", () => {
  assert.equal(toPlainText("**Gras** et <b>html</b> [lien](https://x.y)"), "Gras et html lien");
  assert.equal(toPlainText(null), "");
  const cut = truncateText("mot ".repeat(80));
  assert.ok(cut.length <= SEO_DESCRIPTION_MAX && cut.endsWith("…"), cut);
  assert.equal(truncateText("court"), "court");
  assert.equal(pageDescription(truncateForSEO("x ".repeat(200))), truncateText("x ".repeat(200)));
  assert.equal(brandedTitle("Formation introuvable.", "9antra.tn"), "Formation introuvable — 9antra.tn");
  assert.equal(brandedTitle("Offre", "9antra.tn", { separator: " | " }), "Offre | 9antra.tn");
  assert.equal(brandedTitle("", "9antra.tn"), "9antra.tn");
});

test("text helpers are identical to the front's seoMeta.js", { skip: !existsSync(FRONT_SEO_META) && "dépôt du front absent" }, async () => {
  const front = await import(pathToFileURL(FRONT_SEO_META).href);
  assert.equal(front.SEO_DESCRIPTION_MAX, SEO_DESCRIPTION_MAX);
  assert.equal(front.NOINDEX_FOLLOW, "noindex, follow");
  for (const sample of SAMPLES) {
    assert.equal(toPlainText(sample), front.toPlainText(sample), sample);
    assert.equal(truncateText(sample), front.truncateText(sample), sample);
    assert.equal(truncateText(sample, 60), front.truncateText(sample, 60), sample);
    assert.equal(brandedTitle(sample, "9antra.tn"), front.brandedTitle(sample, "9antra.tn"), sample);
    assert.equal(brandedTitle(sample, "9antra.tn", { separator: " | " }), front.brandedTitle(sample, "9antra.tn", { separator: " | " }), sample);
  }
});

test("escapeHtml escapes every HTML-significant character", () => {
  assert.equal(escapeHtml(`<a href="x" title='y'>&</a>`), "&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;");
  assert.equal(escapeHtml(null), "");
  assert.equal(escapeHtml(42), "42");
});

const LS = String.fromCharCode(0x2028);
const PS = String.fromCharCode(0x2029);

test("jsonForScript: data can never close the script element", () => {
  const data = { name: "</script><script>alert(1)</script>", comment: "<!-- x -->", amp: "a & b", line: `a${LS}b${PS}c` };
  const text = jsonForScript(data);
  assert.doesNotMatch(text, new RegExp(`[<>&${LS}${PS}]`));
  assert.deepEqual(JSON.parse(text), data);
});

test("dates: full ISO, Tunis offset, French formatting", () => {
  assert.equal(isoDateTime("2026-11-10T00:00:00Z"), "2026-11-10T00:00:00.000Z");
  assert.equal(isoDateTime("nope"), "");
  assert.equal(isoDateTime(null), "");
  assert.equal(tunisDateTime(new Date("2026-10-24T19:00:00.000Z")), "2026-10-24T20:00:00+01:00");
  assert.equal(tunisDateTime("2026-12-31T23:30:00.000Z"), "2027-01-01T00:30:00+01:00");
  assert.equal(tunisDateTime(undefined), "");
  assert.match(formatDateFr("2026-11-10T00:00:00Z"), /^10 novembre 2026$/);
  assert.match(formatDateFr("2026-10-24T19:00:00Z", { dateStyle: "full" }), /^samedi 24 octobre 2026$/);
  assert.equal(formatTimeFr("2026-10-24T19:00:00Z"), "20:00");
  // Fuseau invalide : repli sur Africa/Tunis plutôt qu'une exception.
  assert.equal(formatTimeFr("2026-10-24T19:00:00Z", { timeZone: "Nowhere/Invalid" }), "20:00");
  assert.equal(formatDateFr(""), "");
});

test("isSafeContentUrl accepts site paths and https only", () => {
  assert.equal(isSafeContentUrl("/pack-pfe"), true);
  assert.equal(isSafeContentUrl("https://9antra.tn/pack-pfe"), true);
  for (const value of ["//evil.example", "http://x.y", "javascript:alert(1)", "https://user:pass@x.y", "", null]) {
    assert.equal(isSafeContentUrl(value), false, String(value));
  }
});
