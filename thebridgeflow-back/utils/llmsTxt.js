/* llms.txt et llms-full.txt (format llmstxt.org) : présentation du site en
   Markdown pour les assistants IA, servie à https://9antra.tn/llms.txt par le
   nginx du front (backend : GET /api/seo/llms.txt et /api/seo/llms-full.txt).
   Uniquement les textes du site (fr.json, pied de page, mentions légales) et
   les données publiques de la base : aucun fait inventé, jamais de nom
   d'étudiant. Fonctions PURES, testées dans tests/llmsTxt.test.js. */
import { pageUrl } from "./linkPreview.js";
import { BRAND_NAME, PAGE_TEXTS, SITE, TECH_LABELS, displayedFormationTitle, fr } from "./seoContent.fr.js";
import { formatDateFr, formatTimeFr, toPlainText, truncateText } from "./seoText.js";

// Texte sur une ligne (Markdown et retours à la ligne retirés).
export function mdLine(value) {
  return toPlainText(value);
}

// Texte d'un lien Markdown : crochets échappés.
export function mdLinkText(value) {
  return mdLine(value).replace(/([[\]\\])/g, "\\$1");
}

// Adresse d'un lien Markdown : espaces et parenthèses encodés.
export function mdUrl(value) {
  return String(value ?? "").trim().replace(/ /g, "%20").replace(/\(/g, "%28").replace(/\)/g, "%29");
}

const item = (name, url, note) => `- [${mdLinkText(name)}](${mdUrl(url)})${note ? `: ${mdLine(note)}` : ""}`;
const section = (title, lines) => (lines.length ? `## ${title}\n\n${lines.join("\n")}\n` : "");

const PLAN_LABEL = (plan) => (
  `${fr(`tarifs.${plan.key}`).name} : ${plan.monthly} ${fr("tarifs.currency")}${fr("tarifs.perMonth")} ` +
  `(${fr("tarifs.billing.pack")} : ${plan.pack} ${fr("tarifs.currency")}${fr("tarifs.perTwoMonths")})`
);

function planPriceLine(plan, isPack) {
  const label = fr(isPack ? "tarifs.billing.pack" : "tarifs.billing.monthly");
  const amount = isPack ? plan.pack : plan.monthly;
  const standard = isPack ? plan.standardPack : plan.standardMonthly;
  const saving = isPack ? plan.savingPack : plan.savingMonthly;
  const period = fr(isPack ? "tarifs.perTwoMonths" : "tarifs.perMonth");
  const savingSuffix = fr(isPack ? "tarifs.savingsPackSuffix" : "tarifs.savingsMonthlySuffix");
  const standardText = standard === null
    ? ""
    : ` (${fr("tarifs.price.standard")} : ${standard} ${fr("tarifs.currency")}${period})`;
  const savingText = saving === null
    ? ""
    : ` — ${fr("tarifs.savingsPrefix")} ${saving} ${fr("tarifs.currency")} ${savingSuffix}`;
  return `${label} : ${amount} ${fr("tarifs.currency")}${period}${standardText}${savingText}`;
}

function planFacts(plan, texts) {
  return [
    texts.tag,
    texts.discount,
    `${texts.factOneLabel} : ${texts.factOne}`,
    `${texts.factTwoLabel} : ${texts.factTwo}`,
    texts.replayTitle,
    ...Array.from({ length: plan.featureCount }, (_, index) => texts[`feature${index + 1}`]),
  ].filter(Boolean);
}

// « Présentiel : 490 DT/Mois ; En ligne : 390 DT/Mois ; Enregistrements : 150 DT/Mois »
function formationPrices(formation) {
  return [
    ["formationDetail.priceOnsite", formation.price?.onsite],
    ["formationDetail.priceOnline", formation.price?.online],
    ["formationDetail.priceRecordings", formation.price?.recordings],
  ].filter(([, value]) => value).map(([key, value]) => `${fr(key)} : ${value}`).join(" ; ");
}

function formationNote(formation) {
  const parts = [
    formation.description ? truncateText(formation.description, 220) : "",
    formation.duration ? `${fr("offers.durationLabel")} : ${formation.duration}` : "",
    formation.mode ? `${fr("events.modeLabel")} : ${formation.mode}` : "",
    formationPrices(formation),
  ].filter(Boolean);
  return parts.join(" — ");
}

function eventWhen(event) {
  const timeZone = event.timezone || "Africa/Tunis";
  const date = formatDateFr(event.startsAt, { dateStyle: "full", timeZone });
  const time = formatTimeFr(event.startsAt, { timeZone });
  return [date, time].filter(Boolean).join(", ");
}

function eventNote(event) {
  const mode = fr("events.modes")[event.mode];
  return [eventWhen(event), mode, event.category].filter(Boolean).join(" — ");
}

const workPath = (work) => `${work.kind === "presentation" ? "/presentations-pfe" : "/rapports-stage-pfe"}/${work._id}`;

function workNote(work) {
  return [
    [work.university, work.year].filter(Boolean).join(" · "),
    work.domain,
    (work.technologies || []).join(", "),
    work.summary ? truncateText(work.summary, 200) : "",
  ].filter(Boolean).join(" — ");
}

/* ── Contenu commun aux deux fichiers ─────────────────────────────────────── */
function summary(siteUrl) {
  const url = (path) => pageUrl(siteUrl, path);
  return `# ${BRAND_NAME}

> ${mdLine(fr("landing.footerTagline"))}

${mdLine(fr("landing.aboutSub"))}

${mdLine(fr("landing.seoDescription"))}

- ${mdLine(fr("landing.missionLabel"))} : ${mdLine(fr("landing.missionText"))}
- ${mdLine(fr("landing.visionLabel"))} : ${mdLine(fr("landing.visionText"))}
- ${mdLine(fr("mentionsLegales.editorIntro"))}
- ${mdLine(fr("landing.contactPhone"))} : ${SITE.phone} — ${mdLine(fr("profile.email"))} : ${SITE.email} — [${mdLinkText(fr("nav.contact"))}](${url("/contact")})
`;
}

function linkSections({ siteUrl, formations = [], offerTotal = 0, events = [], news = [], studentWorks = [] }) {
  const url = (path) => pageUrl(siteUrl, path);
  const presentations = studentWorks.filter((work) => work.kind === "presentation");
  const reports = studentWorks.filter((work) => work.kind === "report");
  return [
    section("Programmes", [
      item(fr("nav.pfePack"), url("/pack-pfe"), fr("pfePack.aboutDescription")),
      item(fr("nav.summerCamp"), url("/summer-camp"), fr("summerCamp.aboutDescription")),
      item(fr("formations.pageTitle"), url("/formations"), fr("formations.subtitle")),
      item(fr("nav.pricing"), url("/tarifs"), `${fr("tarifs.subtitle")} ${PAGE_TEXTS.pricingPlans.map(PLAN_LABEL).join(" ; ")}.`),
    ]),
    section(fr("nav.formations"), formations.map((formation) => item(
      displayedFormationTitle(formation.title),
      url(`/formations/${formation.slug}`),
      formationNote(formation),
    ))),
    section(fr("offers.hero_title"), [
      item(fr("offers.hero_title"), url("/offers"), [
        offerTotal > 0 ? fr("offers.available", { count: offerTotal }) : "",
        fr("offers.hero_subtitle"),
      ].filter(Boolean).join(" — ")),
    ]),
    section(`${fr("events.title")} — ${fr("events.period").upcoming}`, events.length
      ? events.map((event) => item(event.title, url(`/events/${event._id}`), eventNote(event)))
      : [item(fr("events.title"), url("/events"), fr("events.empty"))]),
    section(fr("news.title"), news.map((article) => item(
      article.title,
      url(`/blog/${article._id}`),
      [formatDateFr(article.publishedAt), article.category].filter(Boolean).join(" — "),
    ))),
    section(fr("studentWorks.presentationsTitle"), [
      item(fr("landing.footerPresentations"), url("/presentations-pfe"), fr("studentWorks.presentationsDescription")),
      ...presentations.map((work) => item(work.title, url(workPath(work)), workNote(work))),
    ]),
    section(fr("studentWorks.reportsTitle"), [
      item(fr("landing.footerReports"), url("/rapports-stage-pfe"), fr("studentWorks.reportsDescription")),
      ...reports.map((work) => item(work.title, url(workPath(work)), workNote(work))),
    ]),
    section(fr("nav.contact"), [
      item(fr("landing.footerContact"), url("/contact"), `${fr("landing.contactPhone")} : ${SITE.phone} ; ${fr("profile.email")} : ${SITE.email}`),
      ...SITE.locations.map((place) => item(place.text, place.mapUrl, "")),
      ...SITE.socials.map((social) => item(social.name, social.url, "")),
      item("WhatsApp", SITE.whatsappUrl, SITE.phone),
    ]),
    section("Pages utiles", [
      item(fr("landing.footerAbout"), url("/about"), fr("landing.aboutSeoDescription")),
      item(fr("landing.footerContact"), url("/contact"), fr("landing.contactSeoDescription")),
      item(fr("nav.pricing"), url("/tarifs"), PAGE_TEXTS.pricingDescription),
      item(fr("nav.testimonials"), url("/testimonials"), fr("testimonials.seoDescription")),
      item(fr("aide.title"), url("/aide"), PAGE_TEXTS.helpDescription),
      item(fr("guides.title"), url("/guides"), PAGE_TEXTS.guidesDescription),
      item(fr("nav.events"), url("/events"), fr("events.seoDescription")),
      item(fr("nav.news"), url("/blog"), fr("news.seoDescription")),
      item(fr("mentionsLegales.title"), url("/mentions-legales"), fr("mentionsLegales.seoDescription")),
      item(fr("confidentialite.title"), url("/confidentialite"), fr("confidentialite.seoDescription")),
      item(fr("cgu.title"), url("/cgu"), fr("cgu.seoDescription")),
    ]),
  ].filter(Boolean);
}

/* ── Textes complets (llms-full.txt) ──────────────────────────────────────── */
const para = (text) => mdLine(text);
const bullets = (items) => items.filter(Boolean).map((text) => `- ${mdLine(text)}`).join("\n");

function programText(ns) {
  const pt = (key) => fr(`${ns}.${key}`);
  return `### ${mdLine(pt("heroTitle"))}

${para(pt("heroDescription"))}

#### ${mdLine(pt("aboutTitle"))}

${para(pt("aboutDescription"))}

${bullets(["stepOne", "stepTwo", "stepThree"].map((key) => `${pt(`${key}Title`)} : ${pt(`${key}Description`)}`))}

#### ${mdLine(pt("ctaTitle"))}

${para(pt("ctaDescription"))}`;
}

function weekLines(weeks) {
  return [...weeks].sort((x, y) => x.week - y.week).map((week) => {
    const phase = typeof week.phase === "string" && week.phase.trim() ? `${week.phase.trim()} — ` : "";
    return `${phase}${fr("formationDetail.week")} ${week.week} : ${[week.videoTitle, week.content].filter(Boolean).join(" — ")}`;
  });
}

function formationText(siteUrl, formation) {
  const weeks = Array.isArray(formation.weeks) ? formation.weeks : [];
  const supervision = Array.isArray(formation.supervision) ? formation.supervision : [];
  const techs = (formation.technologies || []).map((slug) => TECH_LABELS[slug]).filter(Boolean);
  const facts = [
    formation.level ? `${fr("formationDetail.level")} : ${formation.level}` : "",
    formation.duration ? `${fr("offers.durationLabel")} : ${formation.duration}` : "",
    formation.mode ? `${fr("events.modeLabel")} : ${formation.mode}` : "",
    formation.certificate ? `${fr("formationDetail.certificate")} : ${fr("formationDetail.certificateYes")}` : "",
    formationPrices(formation),
    techs.length ? `${fr("formationDetail.technologiesTitle")} : ${techs.join(", ")}` : "",
  ];
  return `### [${mdLinkText(displayedFormationTitle(formation.title))}](${mdUrl(pageUrl(siteUrl, `/formations/${formation.slug}`))})

${formation.description ? `${para(formation.description)}\n\n` : ""}${bullets(facts)}
${weeks.length ? `\n#### ${mdLine(fr("formationDetail.curriculum"))}\n\n${bullets(weekLines(weeks))}\n` : ""}${supervision.length ? `\n#### ${mdLine(fr("formationDetail.supervision"))}\n\n${bullets(weekLines(supervision))}\n` : ""}`;
}

function fullSections({ siteUrl, formations = [], news = [] }) {
  const plans = PAGE_TEXTS.pricingPlans.map((plan) => {
    const texts = fr(`tarifs.${plan.key}`);
    return `### ${mdLine(texts.name)} — ${plan.monthly} ${fr("tarifs.currency")}${fr("tarifs.perMonth")}${plan.highlight ? ` (${fr("tarifs.popularBadge")})` : ""}

${para(planPriceLine(plan, false))}

${para(planPriceLine(plan, true))}

${para(texts.desc)}

${bullets(planFacts(plan, texts))}`;
  });
  const faq = [1, 2, 3, 4].map((n) => fr(`aide.faq${n}`));
  const guides = [1, 2, 3, 4, 5].map((n) => fr(`guides.guide${n}`));
  return [
    `## ${mdLine(fr("landing.aboutTitle"))}

${para(fr("landing.aboutSub"))}

- ${mdLine(fr("landing.missionLabel"))} : ${mdLine(fr("landing.missionText"))}
- ${mdLine(fr("landing.visionLabel"))} : ${mdLine(fr("landing.visionText"))}
${bullets([1, 2, 3, 4].map((n) => `${fr(`landing.aboutCard${n}Title`)} : ${fr(`landing.aboutCard${n}Desc`)}`))}
${bullets(["why3", "why6", "why9"].map((key) => `${fr(`landing.${key}Title`)} : ${fr(`landing.${key}Desc`)}`))}
`,
    `## ${mdLine(fr("nav.pfePack"))}

${programText("pfePack")}
`,
    `## ${mdLine(fr("nav.summerCamp"))}

${programText("summerCamp")}
`,
    formations.length ? `## ${mdLine(fr("formations.pageTitle"))}

${para(fr("formations.subtitle"))}

${formations.map((formation) => formationText(siteUrl, formation)).join("\n")}` : "",
    `## ${mdLine(fr("tarifs.title"))}

${para(fr("tarifs.subtitle"))}

${plans.join("\n\n")}
`,
    `## ${mdLine(fr("aide.title"))}

${faq.map((entry) => `### ${mdLine(entry.q)}\n\n${para(entry.a)}`).join("\n\n")}
`,
    `## ${mdLine(fr("guides.title"))}

${guides.map((guide) => `### ${mdLine(guide.title)}\n\n${guide.steps.map((step, index) => `${index + 1}. ${mdLine(step)}`).join("\n")}`).join("\n\n")}
`,
    news.length ? `## ${mdLine(fr("news.title"))}

${news.map((article) => `### [${mdLinkText(article.title)}](${mdUrl(pageUrl(siteUrl, `/blog/${article._id}`))})

${[formatDateFr(article.publishedAt), article.category].filter(Boolean).join(" — ")}

${para(article.excerpt)}`).join("\n\n")}
` : "",
  ].filter(Boolean);
}

/* llms.txt (full = false) ou llms-full.txt (full = true). `news` : articles
   publiés, du plus récent au plus ancien (les 10 premiers sont repris). */
export function buildLlmsTxt({ siteUrl, formations = [], offerTotal = 0, events = [], news = [], studentWorks = [], full = false } = {}) {
  const latest = news.slice(0, 10);
  const parts = [
    summary(siteUrl),
    ...linkSections({ siteUrl, formations, offerTotal, events, news: latest, studentWorks }),
  ];
  if (full) {
    parts.push(...fullSections({ siteUrl, formations, news: latest }));
  } else {
    parts.push(section("Optional", [item("llms-full.txt", pageUrl(siteUrl, "/llms-full.txt"), "même présentation avec les textes complets des pages publiques")]));
  }
  return `${parts.join("\n").replace(/\n{3,}/g, "\n\n").trim()}\n`;
}
