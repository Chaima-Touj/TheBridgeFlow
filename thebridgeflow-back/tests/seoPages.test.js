import test from "node:test";
import assert from "node:assert/strict";
import { matchSeoRoute, renderDocumentHtml, renderHeadHtml } from "../utils/linkPreview.js";
import { ROUTE_DATA, buildSeoPage, localizeOfferFr, textBlock, titles } from "../utils/seoPages.js";
import { STATIC_SITEMAP_PATHS } from "../utils/sitemap.js";

const SITE = "https://9antra.tn";
const build = (path, data = {}) => buildSeoPage(matchSeoRoute(path), data, { siteUrl: SITE });
const types = (page) => page.jsonLd["@graph"].map((node) => node["@type"]);
const nodeOf = (page, type) => page.jsonLd["@graph"].find((node) => node["@type"] === type);
const both = (page) => `${renderHeadHtml(page, { siteUrl: SITE })}${renderDocumentHtml(page, { siteUrl: SITE })}`;

// Titre et description posés par chaque page React (useDocumentMeta, interface en français).
const STATIC_EXPECTED = {
  "/": ["9antra.tn | Formations, Stages et Encadrement PFE", "Formations pratiques, offres de stage et de PFE en Tunisie et accompagnement personnalisé : 9antra.tn vous aide à développer vos compétences."],
  "/formations": ["Développez vos compétences avec nos formations | 9antra.tn", "Découvrez nos formations en Tunisie et développez des compétences pratiques adaptées au marché. Choisissez votre parcours et préparez votre avenir."],
  "/offers": ["Trouvez votre offre de stage en Tunisie | 9antra.tn", "Découvrez les offres de stage en Tunisie sur 9antra.tn et trouvez une opportunité adaptée à votre profil. Consultez les annonces et postulez."],
  "/events": ["Événements — 9antra.tn", "Découvrez les événements de la communauté 9antra.tn : ateliers, sessions en ligne et rencontres. Consultez le programme et inscrivez-vous en ligne."],
  "/blog": ["Actualités 9antra.tn — Nos dernières nouvelles", "Suivez les actualités de 9antra.tn : annonces, nouvelles formations, événements et temps forts de la communauté étudiante, publiés par notre équipe."],
  "/pack-pfe": ["Pack PFE : accompagnement de projet de fin d'études | 9antra.tn", "Pack PFE 9antra.tn : un accompagnement adapté à ton sujet et à tes technologies pour structurer ton projet de fin d'études et préparer ta soutenance."],
  "/summer-camp": ["Summer Camp : ton stage d'été accompagné | 9antra.tn", "Summer Camp 9antra.tn : profite de l’été pour te former, pratiquer et développer tes compétences techniques avec un accompagnement adapté à tes objectifs."],
  "/tarifs": ["Tarifs — 9antra.tn", "Découvrez nos formules de formation : présentiel, en ligne ou accès aux enregistrements. Choisissez celle qui vous correspond."],
  "/about": ["Votre partenaire pour construire votre parcours professionnel — 9antra.tn", "Découvrez 9antra.tn : formations pratiques, offres de stage et accompagnement PFE pour aider les étudiants à construire leur parcours professionnel."],
  "/contact": ["Parlons de votre projet — 9antra.tn", "Une question sur une formation, un stage ou le Pack PFE ? Contactez l'équipe 9antra.tn par formulaire, e-mail ou téléphone, à Tunis ou à Sousse."],
  "/testimonials": ["Témoignages — 9antra.tn", "Vidéos et retours d'étudiants passés par 9antra.tn : formations, Summer Camp et Pack PFE racontés par celles et ceux qui les ont suivis."],
  "/guides": ["Guides & tutoriels — 9antra.tn", "Des guides pratiques pour bien démarrer sur 9antra.tn : créer son compte, postuler à une offre, suivre une formation."],
  "/aide": ["Aide & FAQ — 9antra.tn", "Besoin d'aide ? Retrouvez les réponses aux questions fréquentes sur 9antra.tn ou contactez notre équipe."],
  "/mentions-legales": ["Mentions légales — 9antra.tn", "Mentions légales de 9antra.tn : éditeur de la plateforme, coordonnées, hébergement, propriété intellectuelle et moyens de contacter notre équipe."],
  "/confidentialite": ["Politique de confidentialité — 9antra.tn", "Politique de confidentialité de 9antra.tn : données personnelles collectées, cookies, utilisation de vos informations et mesures prises pour les protéger."],
  "/cgu": ["Conditions générales d'utilisation — 9antra.tn", "Conditions générales d'utilisation de 9antra.tn : règles d'usage de la plateforme, comptes utilisateurs, liens externes et fin de l'accès au service."],
  "/ceremonie": ["Projets étudiants : votez pour vos favoris | 9antra.tn", "Découvrez les projets des étudiants et votez pour vos 3 favoris lors de la cérémonie 9antra.tn. Soutenez les projets qui vous inspirent."],
  "/ceremonie/archives": ["Archives Cérémonie | 9antra.tn", "Consultez les éditions précédentes de la Cérémonie 9antra.tn et leurs projets primés."],
  "/presentations-pfe": ["Présentations PFE — 9antra.tn", "Découvrez les présentations de soutenance réalisées par les étudiants accompagnés par 9antra.tn."],
  "/rapports-stage-pfe": ["Rapports de stage et PFE — 9antra.tn", "Consultez les rapports de stage et de projets de fin d’études publiés par l’équipe 9antra.tn."],
};

test("every public static page: same title and description as the React page, indexable", () => {
  assert.deepEqual(Object.keys(STATIC_EXPECTED).sort(), [...STATIC_SITEMAP_PATHS].sort());
  for (const [path, [title, description]] of Object.entries(STATIC_EXPECTED)) {
    const page = build(path);
    assert.equal(page.title, title, path);
    assert.equal(page.description, description, path);
    assert.equal(page.robots, "", path);
    assert.equal(page.canonicalPath, path, path);
    assert.equal(page.jsonLdPath, path, path);
    assert.ok(page.main.includes("<h1>"), `${path} has no h1`);
    assert.doesNotMatch(both(page), /TheBridgeFlow|BeeCoders|Qantra/i, path);
  }
});

test("JSON-LD: organization everywhere, website on the home page only, page types and breadcrumbs", () => {
  assert.deepEqual(types(build("/")), ["EducationalOrganization", "WebSite", "WebPage"]);
  assert.equal(nodeOf(build("/"), "WebPage").breadcrumb, undefined);
  assert.deepEqual(types(build("/about")), ["EducationalOrganization", "AboutPage", "BreadcrumbList"]);
  assert.deepEqual(nodeOf(build("/about"), "AboutPage").about, { "@id": `${SITE}/#organization` });
  assert.deepEqual(types(build("/contact")), ["EducationalOrganization", "ContactPage", "BreadcrumbList"]);
  for (const path of ["/formations", "/offers", "/events", "/blog", "/presentations-pfe", "/rapports-stage-pfe"]) {
    assert.deepEqual(types(build(path)), ["EducationalOrganization", "CollectionPage", "BreadcrumbList", "ItemList"], path);
  }
  const webPage = nodeOf(build("/tarifs"), "WebPage");
  assert.deepEqual(webPage, {
    "@type": "WebPage",
    "@id": `${SITE}/tarifs#webpage`,
    url: `${SITE}/tarifs`,
    name: "Tarifs — 9antra.tn",
    description: STATIC_EXPECTED["/tarifs"][1],
    inLanguage: "fr",
    isPartOf: { "@id": `${SITE}/#website` },
    breadcrumb: { "@id": `${SITE}/tarifs#breadcrumb` },
  });
  assert.deepEqual(nodeOf(build("/tarifs"), "BreadcrumbList").itemListElement, [
    { "@type": "ListItem", position: 1, name: "Accueil", item: `${SITE}/` },
    { "@type": "ListItem", position: 2, name: "Tarifs", item: `${SITE}/tarifs` },
  ]);
  assert.deepEqual(nodeOf(build("/rapports-stage-pfe"), "BreadcrumbList").itemListElement.map((item) => item.name), ["Accueil", "Rapports de stage & PFE"]);
});

test("pricing page: current monthly and two-month prices and current plan details", () => {
  const page = build("/tarifs");
  assert.match(page.main, /Tarif mensuel : 390 DT\/Mois \(Tarif standard : 600 DT\/Mois\) — Économisez 210 DT par mois/);
  assert.match(page.main, /Pack de 2 mois : 780 DT\/2 mois \(Tarif standard : 1200 DT\/2 mois\) — Économisez 420 DT au total/);
  assert.match(page.main, /Tarif mensuel : 490 DT\/Mois \(Tarif standard : 600 DT\/Mois\) — Économisez 110 DT par mois/);
  assert.match(page.main, /Pack de 2 mois : 980 DT\/2 mois \(Tarif standard : 1200 DT\/2 mois\) — Économisez 220 DT au total/);
  assert.match(page.main, /Tarif mensuel : 150 DT\/Mois/);
  assert.match(page.main, /Pack de 2 mois : 300 DT\/2 mois/);
  assert.match(page.main, /Espaces de travail : Technopole El Ghazela \(Ariana\), Lac 1 \(Tunis\) et Sahloul \(Sousse\)/);
  assert.doesNotMatch(page.main, /StageFlow|Qantra/);
});

test("pricing page: program curricula come from the supplied formations data", () => {
  const page = build("/tarifs", {
    formations: [
      {
        slug: "devops",
        title: "Formation DevOps réelle",
        duration: "2 mois",
        weeks: [
          { week: 5, phase: "Déploiement", content: "Contenu semaine cinq" },
          { week: 1, phase: "Fondamentaux", content: "Contenu semaine un" },
          { week: 2, phase: "Fondamentaux", content: "Contenu semaine deux" },
        ],
      },
      { slug: "sans-programme", title: "Formation sans semaines", duration: "Durée réelle", weeks: [] },
    ],
  });
  assert.match(page.main, /<h3>Formation DevOps réelle<\/h3>/);
  assert.match(page.main, /<h4>Mois 1 — Fondamentaux<\/h4>[\s\S]*<li>Contenu semaine un<\/li>[\s\S]*<li>Contenu semaine deux<\/li>/);
  assert.match(page.main, /<h4>Mois 2 — Déploiement<\/h4>[\s\S]*<li>Contenu semaine cinq<\/li>/);
  assert.match(page.main, /https:\/\/9antra\.tn\/formations\/devops/);
  assert.match(page.main, /Le programme détaillé n&#39;est pas encore disponible\./);
  assert.match(build("/tarifs", { formations: [] }).main, /Aucune formation n&#39;est disponible pour le moment\./);
});

test("aliases: /conditions and /faq keep the target page, canonical included", () => {
  const terms = build("/conditions");
  assert.equal(terms.title, STATIC_EXPECTED["/cgu"][0]);
  assert.equal(terms.canonicalPath, "/cgu");
  assert.equal(terms.jsonLdPath, "/conditions");
  assert.equal(build("/faq").canonicalPath, "/");
  assert.equal(build("/Formations").canonicalPath, "/formations");
});

const devops = {
  _id: "6a3bd6c8aaaaaaaaaaaaaaaa", slug: "devops", title: "DevOps",
  description: "Maîtrisez les outils DevOps : Docker, Kubernetes, Jenkins, Ansible, Terraform, etc.",
  duration: "2 mois", level: "Intermédiaire à Avancé", mode: "Hybride", certificate: true,
  price: { onsite: "490 DT/Mois", online: "390 DT/Mois", recordings: "150 DT/Mois" }, image: "",
  technologies: ["docker", "unknown-tech"], features: [], faq: [],
  weeks: [{ week: 2, phase: "", content: "Docker" }, { week: 1, phase: "Bases", content: "Linux & Git", videoTitle: "Intro" }],
  supervision: [{ week: 1, content: "Revue" }],
};
const ai = { ...devops, _id: "6a3bd6c8aaaaaaaaaaaaaaab", slug: "ai", title: "Artificial Intelligence (IA Chatbot)" };

test("formations list: displayed titles, static illustrations, ItemList of the cards", () => {
  const page = build("/formations", { formations: [devops, ai] });
  const list = nodeOf(page, "ItemList");
  assert.deepEqual(list.itemListElement, [
    { "@type": "ListItem", position: 1, url: `${SITE}/formations/devops`, name: "DevOps" },
    { "@type": "ListItem", position: 2, url: `${SITE}/formations/ai`, name: "Artificial Intelligence (AI Chatbot / Système de recommandation)" },
  ]);
  assert.match(page.main, /<img src="https:\/\/9antra\.tn\/images\/formations\/ai\.webp" alt="Artificial Intelligence \(AI Chatbot \/ Système de recommandation\)" width="800" height="500" loading="lazy" \/>/);
  assert.match(page.main, /Sem\. 2 — Docker/);
  assert.match(page.main, /1 session d&#39;encadrement/);
  assert.match(build("/formations", { formations: [] }).main, /Aucune formation disponible pour le moment\./);
});

test("formation detail: React title formula, truncated description, Course, image", () => {
  const page = build("/formations/ai", { formation: ai });
  // Titre de la page : titre brut (la réécriture IA ne concerne que l'affichage).
  assert.equal(page.title, "Artificial Intelligence (IA Chatbot) — 9antra.tn");
  assert.equal(page.description, devops.description);
  assert.equal(page.canonicalPath, "/formations/ai");
  assert.deepEqual(page.image, { url: `${SITE}/images/formations/ai.webp`, alt: "Artificial Intelligence (AI Chatbot / Système de recommandation)", width: 800, height: 500 });
  assert.deepEqual(types(page), ["EducationalOrganization", "WebPage", "BreadcrumbList", "Course"]);
  assert.equal(nodeOf(page, "Course").name, "Artificial Intelligence (AI Chatbot / Système de recommandation)");
  assert.equal(nodeOf(page, "WebPage").mainEntity["@id"], `${SITE}/formations/ai#course`);
  assert.match(page.main, /<h1>Artificial Intelligence \(AI Chatbot \/ Système de recommandation\)<\/h1>/);
  assert.match(page.main, /<h2>Ce que vous apprendrez<\/h2>\n<ul><li>Linux &amp; Git<\/li><li>Docker<\/li><\/ul>/);
  assert.match(page.main, /<h2>Technologies couvertes<\/h2>\n<ul><li>Docker<\/li><\/ul>/);
  assert.match(page.main, /<h3>Bases<\/h3>/);
  assert.match(page.main, /<h3>Mois 1<\/h3>/);
  assert.match(page.main, /Enregistrements : 150 DT\/Mois/);

  const long = { ...devops, description: `${"Une description très longue ".repeat(12)}fin.` };
  const longPage = build("/formations/devops", { formation: long });
  assert.ok(longPage.description.length <= 155 && longPage.description.endsWith("…"), longPage.description);
  // Sans description : celle de la liste (la page React n'en pose aucune).
  assert.equal(build("/formations/devops", { formation: { ...devops, description: "" } }).description, STATIC_EXPECTED["/formations"][1]);
});

test("missing formation: React not-found title, noindex, no canonical, organization only", () => {
  const page = build("/formations/nope", { formation: null });
  assert.equal(page.title, "Formation introuvable — 9antra.tn");
  assert.equal(page.robots, "noindex, follow");
  assert.equal(page.canonicalPath, null);
  assert.deepEqual(types(page), ["EducationalOrganization"]);
  assert.doesNotMatch(renderHeadHtml(page, { siteUrl: SITE }), /canonical|og:url/);
});

const offer = {
  _id: "6a33efd3e84724e51eb60848", title: "THREATSENTRY (LIGHTWEIGHT SIEM)", description: "English text",
  companyName: "BeeCoders / Qantra.tn", domain: "Cloud", location: "Lac 1, Tunis / Remotely", duration: "4 to 6 months",
  type: "PFE", skills: ["React.js"], nbrInterns: "1 ou 2", isActive: true,
  translations: { fr: { title: "THREATSENTRY (SIEM MULTI-LOCATAIRE LÉGER POUR LES ENTREPRISES MID-MARKET)", description: "Les entreprises mid-market sont vulnérables.\nSecond paragraphe.", domain: "", location: "", duration: "4 à 6 mois", skills: [] } },
};

test("offers: French translation like localizeOffer, React title formula, no company name", () => {
  const localized = localizeOfferFr(offer);
  assert.equal(localized.title, offer.translations.fr.title);
  assert.equal(localized.domain, "Cloud");
  assert.equal(localized.duration, "4 à 6 mois");
  assert.deepEqual(localized.skills, ["React.js"]);

  const page = build(`/offers/${offer._id}`, { offer, offerPublic: true });
  assert.equal(page.title, "THREATSENTRY (SIEM MULTI-LOCATAIRE LÉGER POUR LES… | 9antra.tn");
  assert.equal(page.title, titles.offer(offer.translations.fr.title));
  assert.equal(page.description, "Les entreprises mid-market sont vulnérables. Second paragraphe.");
  assert.equal(page.robots, "");
  assert.deepEqual(types(page), ["EducationalOrganization", "WebPage", "BreadcrumbList"]);
  assert.doesNotMatch(both(page), /JobPosting|BeeCoders|Qantra/);
  assert.match(page.main, /<dt>Ville<\/dt><dd>Lac 1, Tunis \/ Remotely<\/dd>/);

  const inactive = build(`/offers/${offer._id}`, { offer: { ...offer, isActive: false }, offerPublic: false });
  assert.equal(inactive.title, page.title);
  assert.equal(inactive.robots, "noindex, follow");
  assert.equal(inactive.canonicalPath, null);

  assert.equal(build("/offers/zzz", { offer: null }).title, "Offre introuvable | 9antra.tn");

  const list = build("/offers", { offers: [offer], offerTotal: 216 });
  assert.match(list.main, /<p>216 offres disponibles<\/p>/);
  assert.equal(nodeOf(list, "ItemList").itemListElement[0].name, offer.translations.fr.title);
  assert.doesNotMatch(both(list), /BeeCoders|Qantra/);

  const frenchList = build("/offres", { offers: [], offerTotal: 216 });
  assert.equal(frenchList.title, list.title);
  assert.equal(frenchList.canonicalPath, "/offers");
  assert.match(renderHeadHtml(frenchList, { siteUrl: SITE }), /<link rel="canonical" href="https:\/\/9antra\.tn\/offers"/);
});

const event = {
  _id: "6abea2adf618c2e5bab05404", title: "Free Workshop - Cybersecurity", description: "Ligne 1\nLigne 2\n\nParagraphe 2",
  image: "https://drive.google.com/file/d/1mMeJ0WjEkSjJ6p5bta6KxpU-V88txgxb/view?usp=drive_link", category: "Cybersecurity",
  startsAt: new Date("2026-10-24T19:00:00.000Z"), endsAt: new Date("2026-10-24T21:00:00.000Z"), timezone: "Africa/Tunis",
  mode: "hybrid", location: "https://maps.app.goo.gl/R4JBunHzfqFemjNX9", status: "published",
};

test("event detail and list: React titles, Drive image, Event JSON-LD, paragraphs kept", () => {
  const page = build(`/events/${event._id}`, { event });
  assert.equal(page.title, "Free Workshop - Cybersecurity — 9antra.tn");
  assert.equal(page.description, "Ligne 1 Ligne 2 Paragraphe 2");
  assert.equal(page.image.url, `${SITE}/api/drive-thumbnail/1mMeJ0WjEkSjJ6p5bta6KxpU-V88txgxb`);
  assert.deepEqual(types(page), ["EducationalOrganization", "WebPage", "BreadcrumbList", "Event"]);
  assert.equal(nodeOf(page, "Event").startDate, "2026-10-24T20:00:00+01:00");
  assert.match(page.main, /<p>Ligne 1<br>Ligne 2<\/p>\n<p>Paragraphe 2<\/p>/);
  assert.match(page.main, /<img src="https:\/\/9antra\.tn\/api\/drive-thumbnail\/1mMeJ0WjEkSjJ6p5bta6KxpU-V88txgxb" alt="Free Workshop - Cybersecurity" loading="eager" \/>/);
  assert.match(page.main, /<dd>Hybride<\/dd>/);
  assert.match(build(`/events/${event._id}`, { event: { ...event, status: "cancelled" } }).main, /Cet événement a été annulé\./);

  const missing = build("/events/nope", { event: null });
  assert.equal(missing.title, "Événement introuvable — 9antra.tn");
  assert.equal(missing.description, STATIC_EXPECTED["/events"][1]);
  assert.equal(missing.robots, "noindex, follow");

  const list = build("/events", { events: [event] });
  assert.equal(nodeOf(list, "ItemList").numberOfItems, 1);
  assert.match(list.main, /<p>À venir<\/p>/);
  assert.match(build("/events", { events: [] }).main, /Aucun événement dans cette période\./);
});

const article = {
  _id: "6af3784f9e5850f021cb0760", title: "PFE informatique : le guide pratique", excerpt: "Extrait.",
  content: "## 1. Choisir\n\nUn **bon** sujet <script>alert(1)</script>", conclusion: "Fin.", ctaLabel: "Voir le Pack PFE", ctaUrl: "https://9antra.tn/pack-pfe",
  metaTitle: "PFE informatique : les étapes", metaDescription: "", faq: [{ question: "Quand ?", answer: "**Tôt**." }, { question: "", answer: "x" }],
  category: "Éducation", image: "/images/news-thumbs/a.jpg", author: "Admin StageFlow",
  publishedAt: new Date("2026-11-10T00:00:00.000Z"), updatedAt: new Date("2026-11-11T08:00:00.000Z"),
};

test("news detail: React title and description formulas, BlogPosting, safe Markdown", () => {
  const page = build(`/blog/${article._id}`, { article });
  assert.equal(page.title, "PFE informatique : les étapes — Nos Dernières Actualités | 9antra.tn");
  assert.equal(page.description, "Extrait.");
  assert.equal(page.ogType, "article");
  assert.equal(page.image.url, `${SITE}/images/news-thumbs/a.jpg`);
  const posting = nodeOf(page, "BlogPosting");
  assert.equal(posting.headline, article.title);
  assert.equal(posting.datePublished, "2026-11-10T00:00:00.000Z");
  assert.equal(posting.dateModified, "2026-11-11T08:00:00.000Z");
  assert.deepEqual(posting.author, { "@id": `${SITE}/#organization` });
  assert.match(page.main, /<h2>1\. Choisir<\/h2>/);
  assert.doesNotMatch(page.main, /<script>/);
  assert.match(page.main, /<details open><summary>Quand \?<\/summary><p><strong>Tôt<\/strong>\.<\/p><\/details>/);
  assert.equal(page.main.match(/<details/g).length, 1);
  assert.match(page.main, /<a href="https:\/\/9antra\.tn\/pack-pfe">Voir le Pack PFE<\/a>/);
  // Auteur (ancien nom de projet dans les données) jamais repris.
  assert.doesNotMatch(both(page), /StageFlow/);
  // Sans metaTitle ni description : titre et contenu.
  const plain = build(`/blog/${article._id}`, { article: { ...article, metaTitle: "", excerpt: "", content: "Texte **gras**" } });
  assert.equal(plain.title, "PFE informatique : le guide pratique — Nos Dernières Actualités | 9antra.tn");
  assert.equal(plain.description, "Texte gras");
  // Lien d'appel à l'action non sûr : absent.
  assert.doesNotMatch(build(`/blog/${article._id}`, { article: { ...article, ctaUrl: "javascript:alert(1)" } }).main, /Voir le Pack PFE/);
});

test("missing news: 404 title, invalid id keeps the list title (API 400), both noindex", () => {
  const missing = build("/blog/6af3784f9e5850f021cb0761", { article: null });
  assert.equal(missing.title, "Actualité introuvable — 9antra.tn");
  assert.equal(missing.description, STATIC_EXPECTED["/blog"][1]);
  assert.equal(missing.robots, "noindex, follow");
  const invalid = build("/blog/abc", { article: null, invalidId: true });
  assert.equal(invalid.title, STATIC_EXPECTED["/blog"][0]);
  assert.equal(invalid.robots, "noindex, follow");
});

test("ceremony: project titles only, never student names, team or personal links", () => {
  const project = {
    _id: "6a9b0401a6004008b020cf5b", title: "CareerBoost TN", description: "Plateforme web.", technologies: ["React"],
    coverImage: "", studentId: { name: "Chams Nasr" }, teamMembers: ["Ali Ben Salah"], githubUrl: "https://github.com/chamsnasr411/x",
  };
  const page = build(`/ceremonie/${project._id}`, { ceremonyProject: project });
  assert.equal(page.title, "CareerBoost TN — Cérémonie | 9antra.tn");
  assert.equal(page.description, "Plateforme web.");
  const html = both(page) + both(build("/ceremonie", { ceremonyProjects: [project] })) + both(build("/ceremonie/archives/2025", { editionProjects: [project] }));
  assert.doesNotMatch(html, /Chams|Nasr|chamsnasr|Ali Ben Salah/i);

  const missing = build("/ceremonie/nope", { ceremonyProject: null });
  assert.equal(missing.robots, "noindex, follow");

  const edition = build("/ceremonie/archives/2025", { editionProjects: [project] });
  assert.equal(edition.title, "Cérémonie 2025 — Archives | 9antra.tn");
  assert.equal(edition.description, "Découvrez les projets de la Cérémonie 2025 chez 9antra.tn.");
  assert.equal(edition.robots, "");
  assert.equal(build("/ceremonie/archives/2030", { editionProjects: [] }).robots, "noindex, follow");
  assert.match(build("/ceremonie/archives", { ceremonyEditions: [{ edition: 2025, projectCount: 1 }] }).main, /Cérémonie 2025<\/a> — 1 projet/);
});

test("student works: list and detail titles, document types, never the private file", () => {
  const work = {
    _id: "6a9b0401a6004008b020cf5c", kind: "report", reportType: "stage", title: "Rapport X", summary: "Résumé du rapport.",
    university: "ESPRIT", year: 2026, company: "Entreprise", domain: "Web", technologies: ["React", "Node.js"],
    thumbnail: "https://drive.google.com/thumbnail?id=1PViqN6P8klwrnL05c7PiA6abdazIaEIK", media: { file: "works/secret.pdf" },
  };
  const page = build(`/rapports-stage-pfe/${work._id}`, { studentWork: work });
  assert.equal(page.title, "Rapport X — 9antra.tn");
  assert.equal(page.description, "Résumé du rapport.");
  const report = nodeOf(page, "Report");
  assert.equal(report.keywords, "React, Node.js");
  assert.deepEqual(report.about, { "@type": "Thing", name: "Web" });
  assert.equal(report.dateCreated, "2026");
  assert.match(page.main, /Rapport de stage/);
  assert.doesNotMatch(both(page), /secret\.pdf|\/file/);
  assert.deepEqual(nodeOf(page, "BreadcrumbList").itemListElement.map((item) => item.name), ["Accueil", "Rapports de stage & PFE", "Rapport X"]);

  // Mauvais type (rapport ouvert sous /presentations-pfe) : introuvable comme dans la page React.
  const wrongKind = build(`/presentations-pfe/${work._id}`, { studentWork: work });
  assert.equal(wrongKind.title, "Document introuvable");
  assert.equal(wrongKind.robots, "noindex, follow");

  const presentation = build(`/presentations-pfe/${work._id}`, { studentWork: { ...work, kind: "presentation", summary: "" } });
  assert.equal(nodeOf(presentation, "PresentationDigitalDocument").name, "Rapport X");
  assert.equal(presentation.description, STATIC_EXPECTED["/presentations-pfe"][1]);

  const list = build("/rapports-stage-pfe", { studentWorks: [work, { ...work, _id: "6a9b0401a6004008b020cf5d", kind: "presentation" }] });
  assert.equal(nodeOf(list, "ItemList").numberOfItems, 1);
  assert.match(build("/presentations-pfe", { studentWorks: [] }).main, /Aucun document publié pour le moment/);
});

test("private and unknown pages: React titles, noindex, no secret in the output", () => {
  const expected = {
    "/login": "Se connecter — 9antra.tn",
    "/register": "Créer un compte — 9antra.tn",
    "/forgot-password": "Mot de passe oublié — 9antra.tn",
    "/reset-password/SECRET-TOKEN": "Nouveau mot de passe — 9antra.tn",
    "/verify-email/someone@example.com": "Vérifiez votre email — 9antra.tn",
    "/newsletter/unsubscribe/SECRET-TOKEN": "Désabonnement à la newsletter — 9antra.tn",
    "/preview/event-feedback": "Aperçu feedback événement — 9antra.tn",
    "/nope": "Page introuvable — 9antra.tn",
  };
  for (const [path, title] of Object.entries(expected)) {
    const page = build(path);
    assert.equal(page.title, title, path);
    assert.equal(page.robots, "noindex, follow", path);
    assert.equal(page.canonicalPath, null, path);
    assert.doesNotMatch(both(page), /SECRET|someone/, path);
  }
  assert.equal(build("/newsletter/unsubscribe/x").description, "Confirmez votre désabonnement de la newsletter 9antra.tn.");
  assert.equal(build("/nope").description, "La page que vous cherchez n'existe pas ou a été déplacée.");
  assert.equal(build("/reset-password/x").jsonLdPath, "/reset-password/:token");
  assert.equal(build("/dashboard/admin/users").jsonLdPath, "/dashboard/admin/users");
});

test("hackathon registration: useful share metadata, noindex, and no canonical URL", () => {
  for (const path of ["/hackathon", "/hackathon/register"]) {
    const page = build(path);
    assert.equal(page.title, "Partage ta participation au hackathon — 9antra.tn");
    assert.equal(page.description, "Renseigne tes coordonnées et, si tu le souhaites, les informations sur l’événement et le prix remporté.");
    assert.equal(page.robots, "noindex, follow");
    assert.equal(page.canonicalPath, null);
    assert.match(page.main, /Célébrons vos réussites/);
    const head = renderHeadHtml(page, { siteUrl: SITE });
    assert.match(head, /property="og:title" content="Partage ta participation au hackathon — 9antra\.tn"/);
    assert.match(head, /property="og:description" content="Renseigne tes coordonnées et, si tu le souhaites, les informations sur l’événement et le prix remporté\."/);
  }
});

test("Open Door registration: branded title and noindex metadata", () => {
  const page = build("/opendoor");
  assert.equal(page.title, "Inscription à la journée portes ouvertes Open Door — 9antra.tn");
  assert.equal(page.description, "Inscrivez-vous à la journée portes ouvertes 9antra.tn à Tunis ou à Sousse.");
  assert.equal(page.robots, "noindex, follow");
  assert.equal(page.canonicalPath, null);
  assert.match(page.main, /journée portes ouvertes Open Door/);
});

test("/index.html: site defaults, no canonical, organization only", () => {
  const page = build("/index.html");
  assert.equal(page.title, "9antra.tn | Formations, Stages et Encadrement PFE");
  assert.equal(page.description, "9antra.tn : formations pratiques, offres de stage et de PFE, et accompagnement personnalisé pour réussir votre projet de fin d’études.");
  assert.equal(page.canonicalPath, null);
  assert.equal(page.robots, "");
  assert.deepEqual(types(page), ["EducationalOrganization"]);
});

test("home page: first 4 formations, 3 latest articles with images, contact", () => {
  const news = [1, 2, 3, 4].map((n) => ({ _id: `6af3784f9e5850f021cb076${n}`, title: `Article ${n}`, excerpt: "x", category: "c", publishedAt: new Date("2026-11-10T00:00:00Z"), picture: { url: `${SITE}/api/images/news/6af3784f9e5850f021cb076${n}?v=abc`, width: 10, height: 5 } }));
  const formations = [devops, ai, { ...devops, slug: "bi", title: "BI" }, { ...devops, slug: "iot", title: "IoT" }, { ...devops, slug: "mern-stack", title: "MERN" }];
  const page = build("/", { formations, news });
  assert.equal((page.main.match(/<h3><a href="https:\/\/9antra\.tn\/formations\//g) || []).length, 4);
  assert.doesNotMatch(page.main, /MERN/);
  assert.match(page.main, /Article 3/);
  assert.doesNotMatch(page.main, /Article 4/);
  assert.match(page.main, /<img src="https:\/\/9antra\.tn\/api\/images\/news\/6af3784f9e5850f021cb0761\?v=abc" alt="Article 1" width="10" height="5" loading="lazy" \/>/);
  assert.match(page.main, /<a href="tel:\+21658840064">\+216 58 840 064<\/a>/);
  assert.match(page.main, /Sahloul, Sousse — Rockets/);
});

test("route data map only lists known datasets", () => {
  const known = new Set(["formations", "news", "offers", "events", "ceremonyProjects", "ceremonyEditions", "studentWorks"]);
  for (const [kind, names] of Object.entries(ROUTE_DATA)) {
    for (const name of names) assert.ok(known.has(name), `${kind}: ${name}`);
  }
});

test("textBlock keeps paragraphs and line breaks, escaped", () => {
  assert.equal(textBlock("a\nb<c>\n\n\nd"), "<p>a<br>b&lt;c&gt;</p>\n<p>d</p>");
  assert.equal(textBlock("  "), "");
  assert.equal(textBlock(null), "");
});
