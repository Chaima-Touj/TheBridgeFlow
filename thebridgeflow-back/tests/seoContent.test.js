/* Les textes et données du rendu SEO serveur sont des COPIES des sources du
   front : ce test les compare quand le dépôt du front est présent (il est
   ignoré quand le backend est construit seul). */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_HEAD, FORMATION_IMAGE_SLUGS, FR_TEXTS, PAGE_TEXTS, SITE, TECH_LABELS,
  ceremonyEditionDescription, ceremonyEditionTitle, displayedFormationTitle, fr,
} from "../utils/seoContent.fr.js";
import { graph, organizationNode } from "../utils/structuredData.js";

const FRONT = fileURLToPath(new URL("../../thebridgeflow-front/", import.meta.url));
const hasFront = existsSync(`${FRONT}src/i18n/locales/fr.json`);
const skip = !hasFront && "dépôt du front absent";
const read = (path) => readFileSync(`${FRONT}${path}`, "utf8");
// Source d'une page avec la constante de marque remplacée par sa valeur.
const page = (path) => read(path).replace(/\$\{BRAND_NAME\}/g, "9antra.tn");

test("fr(): interpolation and unknown keys", () => {
  assert.equal(fr("offers.available", { count: 216 }), "216 offres disponibles");
  assert.equal(fr("ceremony.editionLabel", { edition: 2025 }), "Cérémonie 2025");
  assert.equal(fr("offers.available"), "{{count}} offres disponibles");
  assert.throws(() => fr("nope.missing"), /Texte SEO inconnu/);
  assert.equal(displayedFormationTitle("Artificial Intelligence (IA Chatbot)"), "Artificial Intelligence (AI Chatbot / Système de recommandation)");
  assert.equal(displayedFormationTitle("DevOps"), "DevOps");
});

test("site name: only 9antra.tn, never the old project names", () => {
  const all = JSON.stringify({ FR_TEXTS, PAGE_TEXTS, SITE, DEFAULT_HEAD });
  assert.doesNotMatch(all, /TheBridgeFlow|StageFlow|BeeCoders|Qantra/i);
  assert.equal(SITE.name, "9antra.tn");
  assert.deepEqual(SITE.alternateNames, ["9antra", "9antra.tn — The Bridge"]);
});

test("every copied text equals fr.json", { skip }, () => {
  const fr = JSON.parse(read("src/i18n/locales/fr.json"));
  const get = (key) => key.split(".").reduce((value, part) => (value == null ? value : value[part]), fr);
  for (const [key, value] of Object.entries(FR_TEXTS)) {
    assert.deepEqual(value, get(key), `${key} differs from fr.json`);
  }
});

test("the landing hero no longer renders its removed brand suffix or paragraph", { skip }, () => {
  const fr = JSON.parse(read("src/i18n/locales/fr.json"));
  const landing = page("src/pages/LandingPage.jsx");
  const seoPages = readFileSync(new URL("../utils/seoPages.js", import.meta.url), "utf8");
  assert.equal(FR_TEXTS["landing.heroTitle2"], fr.landing.heroTitle2);
  assert.equal(fr.landing.heroDesc, undefined);
  assert.doesNotMatch(landing, /landing\.heroDesc|avec 9antra\.tn/);
  assert.doesNotMatch(seoPages, /fr\("landing\.heroDesc"\)/);
});

test("formation illustrations and technology labels equal the front constants", { skip }, () => {
  const images = read("src/constants/formationImages.js");
  const slugs = [...images.slice(images.indexOf("new Set([")).matchAll(/"([a-z0-9-]+)"/g)].map((match) => match[1]);
  assert.deepEqual([...FORMATION_IMAGE_SLUGS], slugs);
  assert.match(images, /\/images\/formations\/\$\{slug\}\.webp/);
  assert.match(images, /800×500/);

  const logos = read("src/constants/techLogos.js");
  const labels = Object.fromEntries([...logos.matchAll(/^\s*([a-z0-9]+):\s*\{[^}]*label:\s*"([^"]+)"/gm)].map((match) => [match[1], match[2]]));
  assert.deepEqual({ ...TECH_LABELS }, labels);
});

test("contact data equals the footer, the contact page and the legal notice", { skip }, () => {
  const footer = read("src/components/common/SiteFooter.jsx");
  for (const social of SITE.socials) assert.ok(footer.includes(`href="${social.url}"`), social.url);
  for (const place of SITE.locations) assert.ok(footer.includes(`href="${place.mapUrl}"`), place.mapUrl);
  assert.ok(footer.includes("FIQR Coworking Space<br />24 Rue Mendes France, Ariana 2036"));
  assert.ok(footer.includes("Lac 1, Tunis — Level 1"));
  assert.ok(footer.includes("Sahloul, Sousse — Rockets"));
  assert.ok(footer.includes(SITE.email));
  assert.ok(footer.includes(SITE.faqUrl));
  assert.ok(footer.includes("© 2026 <bdi>{BRAND_NAME}</bdi>."));
  assert.match(read("src/utils/phoneDisplay.jsx"), new RegExp(`PHONE_NUMBER = "${SITE.phone.replace(/\+/g, "\\+")}"`));
  assert.match(read("src/utils/whatsapp.js"), /21658840064/);
  assert.ok(read("src/pages/legal/LegalNotice.jsx").includes(SITE.headOffice.text));
  for (const asset of [SITE.logo.path, SITE.favicon, SITE.appleTouchIcon, SITE.ogImage.path]) {
    assert.ok(existsSync(`${FRONT}public${asset}`), asset);
  }
});

test("texts written in the pages and title formulas equal the React pages", { skip }, () => {
  const pricing = page("src/pages/PricingPage.jsx");
  assert.ok(pricing.includes(`title: \`${PAGE_TEXTS.pricingTitle}\``));
  assert.ok(pricing.includes(`description: "${PAGE_TEXTS.pricingDescription}"`));
  for (const plan of PAGE_TEXTS.pricingPlans) {
    const sourcePlan = `{ key: "${plan.key}", featureCount: ${plan.featureCount}, monthly: ${plan.monthly}, pack: ${plan.pack}, standardMonthly: ${plan.standardMonthly}, standardPack: ${plan.standardPack}, savingMonthly: ${plan.savingMonthly}, savingPack: ${plan.savingPack} }`;
    assert.ok(pricing.includes(sourcePlan), plan.key);
  }
  assert.ok(pricing.includes('plan.key === "onsite" ? " pr-card--highlight" : ""'));
  const guides = page("src/pages/legal/GuidesPage.jsx");
  assert.ok(guides.includes(`title: \`${PAGE_TEXTS.guidesTitle}\``));
  assert.ok(guides.includes(`description: \`${PAGE_TEXTS.guidesDescription}\``));
  const help = page("src/pages/legal/HelpPage.jsx");
  assert.ok(help.includes(`title: \`${PAGE_TEXTS.helpTitle}\``));
  assert.ok(help.includes(`description: \`${PAGE_TEXTS.helpDescription}\``));
  const archives = page("src/pages/CeremonyArchives.jsx");
  assert.ok(archives.includes(`title: \`${PAGE_TEXTS.ceremonyArchivesTitle}\``));
  assert.ok(archives.includes(`description: \`${PAGE_TEXTS.ceremonyArchivesDescription}\``));
  const archive = page("src/pages/CeremonyArchiveDetail.jsx");
  assert.ok(archive.includes(`title: \`${ceremonyEditionTitle("${edition}")}\``));
  assert.ok(archive.includes(`description: \`${ceremonyEditionDescription("${edition}")}\``));
  assert.ok(page("src/pages/EventFeedbackPreviewPage.jsx").includes(`title: \`${PAGE_TEXTS.eventFeedbackPreviewTitle}\``));
  for (const path of ["src/pages/FormationDetail.jsx", "src/pages/FormationsPage.jsx"]) {
    assert.ok(read(path).includes(`/artificial intelligence/i.test(`) && read(path).includes(`"${PAGE_TEXTS.aiFormationLabel}"`), path);
  }

  // Formules de titre/description reproduites par utils/seoPages.js.
  const formulas = {
    "src/pages/LandingPage.jsx": ['title: t("landing.seoTitle")', 'description: t("landing.seoDescription")'],
    "src/pages/FormationsPage.jsx": ['title: t("formations.seoTitle")', 'description: t("formations.seoDescription")'],
    "src/pages/FormationDetail.jsx": ["`${seoFormation.title} — 9antra.tn`", 'brandedTitle(t("formationDetail.notFound"), BRAND_NAME)', "truncateForSEO(seoFormation.description)", "formationMissing ? NOINDEX_FOLLOW"],
    "src/pages/OffersPage.jsx": ['title: t("offers.seoTitle")', 'description: t("offers.seoDescription")', "localizeOffer(offer, lang)", "const PAGE_SIZE = 9;"],
    "src/pages/PublicOfferDetail.jsx": ['brandedTitle(seoOffer.title, BRAND_NAME, { separator: " | " })', 'brandedTitle(t("offers.offerNotFound"), BRAND_NAME, { separator: " | " })', "truncateForSEO(seoOffer.description)", "localizeOffer(o, lang)"],
    "src/pages/EventsPage.jsx": ['title: `${t("events.title")} — 9antra.tn`', 'description: t("events.seoDescription")', 'useState("upcoming")'],
    "src/pages/HackathonRegister.jsx": ['title: `${t("hackathon.formTitle")} — 9antra.tn`', 'description: t("hackathon.formHelp")', "robots: NOINDEX_FOLLOW"],
    "src/pages/EventDetailPage.jsx": ["`${metaEvent.title} — 9antra.tn`", 'brandedTitle(t("events.notFound"), BRAND_NAME)', 'truncateForSEO(metaEvent.description) : t("events.seoDescription")'],
    "src/pages/BlogPage.jsx": ['title: t("news.seoTitle")', 'description: t("news.seoDescription")'],
    "src/pages/NewsDetailPage.jsx": ['`${seoArticle.metaTitle || seoArticle.title} — ${t("news.title")} | 9antra.tn`', 'brandedTitle(t("news.notFoundTitle"), BRAND_NAME) : t("news.seoTitle")', "truncateForSEO(seoArticle.metaDescription || seoArticle.excerpt || seoArticle.content || seoArticle.title)"],
    "src/pages/PfePackPage.jsx": ['useDocumentMeta({ title: pt("seoTitle"), description: pt("seoDescription") })'],
    "src/pages/PublicInfoPages.jsx": ['useDocumentMeta({ title: `${title} — 9antra.tn`, description: seoDescription })', 't("landing.aboutSeoDescription")', 't("testimonials.seoDescription")', 't("landing.contactSeoDescription")'],
    "src/pages/CeremonyPage.jsx": ['title: t("ceremony.seoTitle")', 'description: t("ceremony.seoDescription")'],
    "src/pages/CeremonyProjectDetail.jsx": ["`${project.title} — Cérémonie | 9antra.tn`", "truncateForSEO(project.description)"],
    "src/pages/StudentWorksPage.jsx": ["useDocumentMeta({ title: t(config.seoTitleKey), description: t(config.descriptionKey), canonicalPath: config.listPath })", "`${work.title} — 9antra.tn`", 't("studentWorks.notFoundTitle")', "truncateForSEO(work.summary || t(config.descriptionKey))"],
    "src/pages/legal/LegalNotice.jsx": ['`${t("mentionsLegales.title")} — 9antra.tn`', 't("mentionsLegales.seoDescription")'],
    "src/pages/legal/PrivacyPolicy.jsx": ['`${t("confidentialite.title")} — 9antra.tn`', 't("confidentialite.seoDescription")'],
    "src/pages/legal/TermsOfUse.jsx": ['`${t("cgu.title")} — 9antra.tn`', 't("cgu.seoDescription")', 'canonicalPath: "/cgu"'],
    "src/pages/NotFound.jsx": ['`${t("notFound.title")} — 9antra.tn`', 't("notFound.subtitle")'],
    "src/pages/auth/Login.jsx": ['`${t("nav.signIn")} — 9antra.tn`'],
    "src/pages/NewsletterUnsubscribePage.jsx": ['`${t("landing.unsubscribeTitle")} — 9antra.tn`', 't("landing.unsubscribeDescription")'],
  };
  for (const [path, snippets] of Object.entries(formulas)) {
    const source = page(path);
    for (const snippet of snippets) assert.ok(source.includes(snippet), `${path}: ${snippet}`);
  }
});

test("default head equals the seo_default block of index.html", { skip: !existsSync(`${FRONT}index.html`) && "index.html absent" }, () => {
  const html = read("index.html");
  const start = html.indexOf('<!--# block name="seo_default" -->');
  const end = html.indexOf("<!--# endblock -->");
  // Bloc absent (ancienne version d'index.html) : seules les valeurs par défaut sont comparées.
  const block = start >= 0 && end > start ? html.slice(start, end) : html;
  assert.ok(block.includes(`<title>${DEFAULT_HEAD.title}</title>`));
  assert.ok(block.includes(`<meta name="description" content="${DEFAULT_HEAD.description}" />`));
  assert.ok(block.includes(`content="${DEFAULT_HEAD.imageAlt}"`));
  const jsonLd = /<script type="application\/ld\+json"[^>]*>([^<]*)<\/script>/.exec(block)?.[1];
  if (jsonLd) assert.deepEqual(JSON.parse(jsonLd), graph([organizationNode("https://9antra.tn")]));
});
