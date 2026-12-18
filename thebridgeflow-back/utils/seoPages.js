/* Pages du rendu SEO serveur. Pour chaque route de l'application :
   - titre et description IDENTIQUES, octet pour octet, à ceux que la page
     React pose avec useDocumentMeta (même formule, mêmes textes de fr.json,
     mêmes coupures que src/utils/seoMeta.js) : l'en-tête ne change pas quand
     le JavaScript s'exécute ;
   - URL canonique, robots (noindex pour les pages privées ou les contenus
     introuvables / non publics), image de partage, JSON-LD (@graph) ;
   - contenu principal du document servi aux robots sans JavaScript.
   Les données arrivent déjà filtrées comme les API publiques (voir
   services/linkPreview.service.js). Jamais de nom d'étudiant.
   Fonctions PURES, testées dans tests/seoPages.test.js. */
import {
  contentImage, defaultImage, formationImage, imageTag, pageUrl,
} from "./linkPreview.js";
import { markdownToHtml } from "./markdownToHtml.js";
import {
  BRAND_NAME, DEFAULT_HEAD, PAGE_TEXTS, SITE, TECH_LABELS,
  ceremonyEditionDescription, ceremonyEditionTitle, displayedFormationTitle, fr,
} from "./seoContent.fr.js";
import {
  NOINDEX_FOLLOW, brandedTitle, escapeHtml, formatDateFr, formatTimeFr, isSafeContentUrl,
  pageDescription, truncateForSEO,
} from "./seoText.js";
import {
  blogPostingNode, breadcrumbNode, courseNode, eventNode, graph, itemListNode,
  organizationNode, studentWorkNode, webPageNode, websiteNode,
} from "./structuredData.js";

const esc = escapeHtml;
const SEP = " — ";

/* ── Formules de titre des pages (même code que les pages React) ─────────── */
export const titles = Object.freeze({
  // « ${title} — ${BRAND_NAME} » : FormationDetail, EventDetailPage, PublicInfoPages, pages légales…
  dash: (label) => `${label}${SEP}${BRAND_NAME}`,
  // PublicOfferDetail : brandedTitle(title, BRAND_NAME, { separator: " | " }).
  offer: (label) => brandedTitle(label, BRAND_NAME, { separator: " | " }),
  // NewsDetailPage : `${metaTitle || title} — ${t("news.title")} | ${BRAND_NAME}`.
  news: (article) => `${article.metaTitle || article.title}${SEP}${fr("news.title")} | ${BRAND_NAME}`,
  // CeremonyProjectDetail : `${title} — Cérémonie | ${BRAND_NAME}`.
  ceremonyProject: (label) => `${label}${SEP}Cérémonie | ${BRAND_NAME}`,
  // StudentWorkDetailPage : `${work.title} — 9antra.tn` (marque écrite en dur).
  studentWork: (label) => `${label}${SEP}9antra.tn`,
  // Contenu introuvable : brandedTitle(t("….notFound"), BRAND_NAME).
  missing: (key, options) => brandedTitle(fr(key), BRAND_NAME, options),
});

/* ── Petits blocs HTML (tout texte est échappé) ──────────────────────────── */
const absolute = (siteUrl, path) => pageUrl(siteUrl, path);
const a = (href, label, attrs = "") => `<a href="${esc(href)}"${attrs}>${esc(label)}</a>`;
const link = (siteUrl, path, label) => a(path.startsWith("/") ? absolute(siteUrl, path) : path, label);
const external = (href, label) => a(href, label, ` rel="noopener"`);
const p = (text) => (text ? `<p>${esc(text)}</p>` : "");
const h = (level, text) => (text ? `<h${level}>${esc(text)}</h${level}>` : "");
const list = (items, tag = "ul") => (items.length ? `<${tag}>${items.map((item) => `<li>${item}</li>`).join("")}</${tag}>` : "");
const textList = (items, tag) => list(items.filter(Boolean).map((item) => esc(item)), tag);

// Texte saisi (description d'offre, d'événement…) : paragraphes et retours à la ligne gardés.
export function textBlock(text) {
  const value = String(text ?? "").replace(/\r\n?/g, "\n").trim();
  if (!value) return "";
  return value.split(/\n{2,}/).map((part) => `<p>${part.split("\n").map(esc).join("<br>")}</p>`).join("\n");
}

const shorten = (text, max) => {
  const value = String(text ?? "");
  return value.length > max ? `${value.slice(0, max)}…` : value;
};

/* ── Fil d'Ariane (JSON-LD + version visible) ───────────────────────────── */
const HOME_CRUMB = () => ({ name: fr("nav.home"), path: "/" });

function breadcrumbHtml(siteUrl, crumbs) {
  if (crumbs.length < 2) return "";
  const items = crumbs.map((crumb, index) => (index === crumbs.length - 1
    ? `<li aria-current="page">${esc(crumb.name)}</li>`
    : `<li>${link(siteUrl, crumb.path, crumb.name)}</li>`));
  return `<nav aria-label="${esc(fr("studentWorks.breadcrumb"))}"><ol>${items.join("")}</ol></nav>`;
}

/* ── Assemblage d'une page ─────────────────────────────────────────────────
   noindex : ni URL canonique ni nœud WebPage (seulement l'organisation). */
function makePage({
  siteUrl, route, title, description, robots = "", canonicalPath = route.staticPath || route.path,
  ogType = "website", image = null, pageType = "WebPage", crumbs = [], nodes = [], mainEntityId,
  about = false, home = false, main = "",
}) {
  const page = {
    title,
    description,
    robots,
    canonicalPath: robots ? null : canonicalPath,
    ogType,
    image,
    jsonLdPath: route.template || route.path,
    main: [robots ? "" : breadcrumbHtml(siteUrl, crumbs), main].filter(Boolean).join("\n"),
  };
  const graphNodes = [organizationNode(siteUrl)];
  if (!robots) {
    const url = absolute(siteUrl, canonicalPath);
    if (home) graphNodes.push(websiteNode(siteUrl));
    graphNodes.push(webPageNode({
      siteUrl, url, type: pageType, name: title, description,
      breadcrumb: crumbs.length > 1, image: image?.url, mainEntityId, about,
    }));
    if (crumbs.length > 1) {
      graphNodes.push(breadcrumbNode(url, crumbs.map((crumb) => ({ name: crumb.name, url: absolute(siteUrl, crumb.path) }))));
    }
    graphNodes.push(...nodes);
  }
  page.jsonLd = graph(graphNodes);
  return page;
}

// Image principale pour le JSON-LD (URL absolue seulement).
const imageUrl = (image) => image?.url || undefined;

/* ── Cartes réutilisées par plusieurs pages ───────────────────────────────
   Les chemins passés à link() ne sont pas encodés : pageUrl() s'en charge. */
function formationCard(siteUrl, formation, { heading = 2, displayed = true, short = false, extra = "" } = {}) {
  const path = `/formations/${formation.slug}`;
  const name = displayed ? displayedFormationTitle(formation.title) : formation.title;
  const image = formationImage({ siteUrl, formation, alt: name });
  const description = short ? shorten(formation.description, 100) : formation.description || fr("formations.subtitle");
  return `<article>
${image ? `<a href="${esc(absolute(siteUrl, path))}">${imageTag(image)}</a>` : ""}
<h${heading}>${link(siteUrl, path, name)}</h${heading}>
${p(description)}
${extra}
</article>`;
}

function formationFacts(formation) {
  const items = [formation.duration];
  if (formation.price?.onsite) items.push(`${fr("formations.onsite")} ${formation.price.onsite}`);
  if (formation.price?.online) items.push(`${fr("formations.online")} ${formation.price.online}`);
  return textList(items);
}

// <time> d'une date enregistrée (rien si la date est absente ou invalide).
function timeTag(value, text) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "";
  return `<p><time datetime="${esc(date.toISOString())}">${esc(text)}</time></p>`;
}

// Image déjà préparée par le service (`picture` : { url, width?, height? }).
const pictureOf = (item, alt) => (item?.picture?.url ? { ...item.picture, alt } : null);

function newsCard(siteUrl, article, { heading = 2 } = {}) {
  const path = `/blog/${article._id}`;
  const image = pictureOf(article, article.title);
  return `<article>
${image ? `<a href="${esc(absolute(siteUrl, path))}">${imageTag(image)}</a>` : ""}
${p(article.category)}
${timeTag(article.publishedAt, formatDateFr(article.publishedAt))}
<h${heading}>${link(siteUrl, path, article.title)}</h${heading}>
${p(article.excerpt)}
<p>${link(siteUrl, path, fr("news.readArticle"))}</p>
</article>`;
}

/* ═════════════════════════ Pages publiques fixes ═════════════════════════ */

function homePage(ctx) {
  const { siteUrl, data } = ctx;
  const formations = (data.formations || []).slice(0, 4);
  const news = (data.news || []).slice(0, 3);
  const main = `<section id="hero">
${p(fr("landing.heroBadge"))}
<h1>${esc(fr("landing.heroTitle1"))} ${esc(fr("landing.heroTitle2"))}</h1>
${p(fr("landing.heroDesc"))}
<p>${link(siteUrl, "/formations", fr("landing.ctaFormations"))} · ${link(siteUrl, "/offers", fr("landing.ctaStart"))}</p>
</section>
<section>
${h(2, fr("landing.techMarqueeTitle"))}
${p(fr("landing.techMarqueeSub"))}
</section>
<section id="formations-populaires">
${h(2, fr("landing.popularTitle"))}
${p(fr("landing.popularSub"))}
${formations.map((formation) => formationCard(siteUrl, formation, {
    heading: 3,
    displayed: false,
    short: true,
    extra: `${textList([formation.duration, formation.price?.onsite])}\n<p>${link(siteUrl, `/formations/${formation.slug}`, fr("landing.viewDetails"))}</p>`,
  })).join("\n")}
<p>${link(siteUrl, "/formations", fr("landing.viewAllFormations"))}</p>
</section>
${testimonialSections(siteUrl, [["landing.testiFormationTitle", "landing.testiFormationSub"], ["landing.testiSummerCampTitle", "landing.testiSummerCampSub"], ["landing.testiPfeTitle", "landing.testiPfeSub"], ["landing.screenshotTestiTitle", "landing.screenshotTestiSub"]])}
<section id="features">
${h(2, fr("landing.whyTitle"))}
${p(fr("landing.whySub"))}
${["why3", "why6", "why9"].map((key) => `${h(3, fr(`landing.${key}Title`))}\n${p(fr(`landing.${key}Desc`))}`).join("\n")}
</section>
${news.length ? `<section id="news">
${h(2, fr("news.title"))}
${p(fr("news.description"))}
${news.map((article) => newsCard(siteUrl, article, { heading: 3 })).join("\n")}
<p>${link(siteUrl, "/blog", fr("landing.newsViewMore"))}</p>
</section>` : ""}
${contactSection(siteUrl, { heading: 2 })}
<section>
${h(3, fr("landing.newsletterTitle"))}
${p(fr("landing.newsletterSub"))}
</section>`;
  return makePage({
    ...ctx,
    title: fr("landing.seoTitle"),
    description: pageDescription(fr("landing.seoDescription")),
    canonicalPath: "/",
    home: true,
    main,
  });
}

function testimonialSections(siteUrl, pairs) {
  return pairs.map(([titleKey, subKey]) => `<section>
${h(2, fr(titleKey))}
${p(fr(subKey))}
</section>`).join("\n");
}

function contactSection(siteUrl, { heading = 2 } = {}) {
  return `<section id="contact">
${h(heading, fr("landing.contactTitle"))}
${p(fr("landing.contactSub"))}
${list([
    `${esc(fr("landing.contactPhone"))} : ${a(SITE.phoneHref, SITE.phone)}`,
    `${esc(fr("profile.email"))} : ${a(`mailto:${SITE.email}`, SITE.email)}`,
  ])}
${h(heading + 1, fr("landing.mapTitle"))}
${list(SITE.locations.map((place) => external(place.mapUrl, place.text)))}
</section>`;
}

const listCrumbs = (name, path) => [HOME_CRUMB(), { name, path }];

function formationsPage(ctx) {
  const { siteUrl, data } = ctx;
  const formations = data.formations || [];
  const cards = formations.map((formation) => {
    const weeks = Array.isArray(formation.weeks) ? formation.weeks : [];
    const supervision = Array.isArray(formation.supervision) ? formation.supervision.length : 0;
    const program = weeks.length
      ? `<details><summary>${esc(fr("formations.viewProgram"))}</summary>
${list(weeks.map((week) => `${esc(fr("formations.week"))} ${esc(week.week)} — ${esc(week.content)}`))}
${supervision ? `<p><strong>${esc(fr("formations.supervision"))} :</strong> ${esc(`${supervision} session${supervision > 1 ? "s" : ""} d'encadrement`)}</p>` : ""}
</details>`
      : "";
    return formationCard(siteUrl, formation, {
      extra: `${formationFacts(formation)}\n${program}\n<p>${link(siteUrl, `/formations/${formation.slug}`, fr("formations.viewDetails"))}</p>`,
    });
  });
  const main = `<section>
${p(fr("nav.formations"))}
${h(1, fr("formations.pageTitle"))}
${p(fr("formations.subtitle"))}
${p(fr("formations.tagline"))}
</section>
${cards.length ? cards.join("\n") : p(fr("formations.empty"))}`;
  const url = absolute(siteUrl, "/formations");
  return makePage({
    ...ctx,
    title: fr("formations.seoTitle"),
    description: pageDescription(fr("formations.seoDescription")),
    pageType: "CollectionPage",
    crumbs: listCrumbs(fr("nav.formations"), "/formations"),
    nodes: [itemListNode(url, formations.map((formation) => ({
      url: absolute(siteUrl, `/formations/${formation.slug}`),
      name: displayedFormationTitle(formation.title),
    })))],
    mainEntityId: `${url}#itemlist`,
    main,
  });
}

// Offre telle qu'affichée en français (localizeOffer de src/services/offers.service.js).
export function localizeOfferFr(offer) {
  if (!offer) return offer;
  const translated = offer.translations?.fr;
  return {
    ...offer,
    title: translated?.title || offer.title,
    description: translated?.description || offer.description,
    domain: translated?.domain || offer.domain,
    location: translated?.location || offer.location,
    duration: translated?.duration || offer.duration,
    skills: translated?.skills?.length ? translated.skills : offer.skills,
  };
}

function offersPage(ctx) {
  const { siteUrl, data } = ctx;
  const offers = (data.offers || []).map(localizeOfferFr);
  const total = Number(data.offerTotal) || 0;
  const cards = offers.map((offer) => {
    const href = `/offers/${offer._id}`;
    const description = String(offer.description || "");
    return `<article>
${p(offer.type)}
<h2>${link(siteUrl, href, offer.title)}</h2>
${textList([offer.location, offer.duration, offer.domain])}
${description ? p(shorten(description, 130)) : ""}
${textList((offer.skills || []).slice(0, 4))}
<p>${link(siteUrl, href, fr("offers.viewDetails"))}</p>
</article>`;
  });
  const main = `<section>
${p(fr("nav.offers"))}
${h(1, fr("offers.hero_title"))}
${p(fr("offers.hero_subtitle"))}
${total > 0 ? p(fr("offers.available", { count: total })) : ""}
</section>
${cards.join("\n")}`;
  const url = absolute(siteUrl, "/offers");
  return makePage({
    ...ctx,
    title: fr("offers.seoTitle"),
    description: pageDescription(fr("offers.seoDescription")),
    pageType: "CollectionPage",
    crumbs: listCrumbs(fr("nav.offers"), "/offers"),
    nodes: [itemListNode(url, offers.map((offer) => ({ url: absolute(siteUrl, `/offers/${offer._id}`), name: offer.title })))],
    mainEntityId: `${url}#itemlist`,
    main,
  });
}

// Lien d'un lieu d'événement : adresse web telle quelle, sinon recherche Google Maps (comme la page).
const mapsUrl = (location) => (/^https?:\/\//i.test(location || "")
  ? location
  : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location || "")}`);

const eventImage = (siteUrl, event) => contentImage({ siteUrl, value: event.image, kind: "event", id: event._id, alt: event.title });

// « 24 oct. 2026, 20:00 » (carte de la liste, fuseau de l'événement).
function eventCardDate(event) {
  try {
    return new Intl.DateTimeFormat("fr", { dateStyle: "medium", timeStyle: "short", timeZone: event.timezone || "Africa/Tunis" }).format(new Date(event.startsAt));
  } catch {
    return formatDateFr(event.startsAt);
  }
}

function eventsPage(ctx) {
  const { siteUrl, data } = ctx;
  const events = data.events || [];
  const cards = events.map((event) => {
    const href = `/events/${event._id}`;
    const image = eventImage(siteUrl, event);
    const mode = fr("events.modes")[event.mode];
    return `<article>
${image ? `<a href="${esc(absolute(siteUrl, href))}">${imageTag(image)}</a>` : ""}
${p(event.category)}
<h2>${link(siteUrl, href, event.title)}</h2>
${timeTag(event.startsAt, eventCardDate(event))}
${list([mode ? esc(mode) : "", event.location ? external(mapsUrl(event.location), event.location) : ""].filter(Boolean))}
${textBlock(event.description)}
<p>${link(siteUrl, href, fr("events.details"))}</p>
</article>`;
  });
  const main = `<section>
${p(fr("events.badge"))}
${h(1, fr("events.title"))}
${p(fr("events.description"))}
</section>
${p(fr("events.period").upcoming)}
${cards.length ? cards.join("\n") : p(fr("events.empty"))}`;
  const url = absolute(siteUrl, "/events");
  return makePage({
    ...ctx,
    title: titles.dash(fr("events.title")),
    description: pageDescription(fr("events.seoDescription")),
    pageType: "CollectionPage",
    crumbs: listCrumbs(fr("nav.events"), "/events"),
    nodes: [itemListNode(url, events.map((event) => ({ url: absolute(siteUrl, `/events/${event._id}`), name: event.title })))],
    mainEntityId: `${url}#itemlist`,
    main,
  });
}

function blogPage(ctx) {
  const { siteUrl, data } = ctx;
  const news = data.news || [];
  const main = `<section>
${p(fr("news.badge"))}
${h(1, fr("news.title"))}
${p(fr("news.description"))}
</section>
${news.length ? news.map((article) => newsCard(siteUrl, article)).join("\n") : p(fr("news.empty"))}`;
  const url = absolute(siteUrl, "/blog");
  return makePage({
    ...ctx,
    title: fr("news.seoTitle"),
    description: pageDescription(fr("news.seoDescription")),
    pageType: "CollectionPage",
    crumbs: listCrumbs(fr("nav.news"), "/blog"),
    nodes: [itemListNode(url, news.map((article) => ({ url: absolute(siteUrl, `/blog/${article._id}`), name: article.title })))],
    mainEntityId: `${url}#itemlist`,
    main,
  });
}

// Pack PFE et Summer Camp (même composant PfePackPage, textes pfePack.* ou summerCamp.*).
const PROGRAMS = {
  pfePack: {
    path: "/pack-pfe",
    ns: "pfePack",
    testimonials: [["pfePack.testimonialsTitle", "pfePack.testimonialsDescription"]],
  },
  summerCamp: {
    path: "/summer-camp",
    ns: "summerCamp",
    testimonials: [["landing.testiFormationTitle", "landing.testiFormationSub"], ["landing.testiSummerCampTitle", "landing.testiSummerCampSub"]],
  },
};

function programPage(ctx, program) {
  const { siteUrl, data } = ctx;
  const config = PROGRAMS[program];
  const pt = (key) => fr(`${config.ns}.${key}`);
  const formations = data.formations || [];
  const trainings = formations.map((formation) => {
    const image = formationImage({ siteUrl, formation, alt: formation.title });
    const href = `/formations/${formation.slug}`;
    return `<article>
${image ? imageTag(image) : ""}
${h(3, formation.title)}
${p(formation.description)}
<p>${link(siteUrl, href, fr("pfePack.discoverTraining"))}</p>
</article>`;
  });
  const main = `<section>
${p(pt("eyebrow"))}
${h(1, pt("heroTitle"))}
${p(pt("heroDescription"))}
${p(fr("pfePack.independentNotice"))}
</section>
<section>
${h(2, pt("aboutTitle"))}
${p(pt("aboutDescription"))}
${["stepOne", "stepTwo", "stepThree"].map((key) => `${h(3, pt(`${key}Title`))}\n${p(pt(`${key}Description`))}`).join("\n")}
</section>
${config.testimonials.map(([titleKey, subKey]) => `<section>
${h(2, fr(titleKey))}
${p(fr(subKey))}
<p>${link(siteUrl, "/testimonials", fr("pfePack.moreTestimonials"))}</p>
</section>`).join("\n")}
<section>
${h(2, fr("pfePack.trainingsTitle"))}
${p(pt("trainingsDescription"))}
${trainings.length ? trainings.join("\n") : p(fr("pfePack.trainingsEmpty"))}
</section>
<section>
${h(2, pt("ctaTitle"))}
${p(pt("ctaDescription"))}
</section>`;
  return makePage({
    ...ctx,
    title: pt("seoTitle"),
    description: pageDescription(pt("seoDescription")),
    crumbs: listCrumbs(fr(program === "pfePack" ? "nav.pfePack" : "nav.summerCamp"), config.path),
    main,
  });
}

const GENERIC_CURRICULUM_PHASE = /^(?:month|mois|level)\s*\d+$/i;

function pricingCurriculumMonths(weeks) {
  if (!Array.isArray(weeks)) return [];
  return [1, 2].map((month) => {
    const monthWeeks = weeks
      .filter((week) => {
        const number = Number(week?.week);
        return Number.isInteger(number) && number > 0 && Math.ceil(number / 4) === month;
      })
      .sort((left, right) => Number(left.week) - Number(right.week));
    const phases = monthWeeks.map((week) => (typeof week.phase === "string" ? week.phase.trim() : ""));
    const firstPhase = phases[0] || "";
    const phase = firstPhase && phases.every((value) => value === firstPhase) && !GENERIC_CURRICULUM_PHASE.test(firstPhase)
      ? firstPhase
      : "";
    return { month, phase, weeks: monthWeeks };
  }).filter((month) => month.weeks.length);
}

function pricingPage(ctx) {
  const { siteUrl } = ctx;
  const formations = Array.isArray(ctx.data.formations) ? ctx.data.formations : [];
  const plans = PAGE_TEXTS.pricingPlans.map((plan) => {
    const texts = fr(`tarifs.${plan.key}`);
    const priceLine = (label, amount, standard, period, saving, savingSuffix) => {
      const standardText = standard === null
        ? ""
        : ` (${fr("tarifs.price.standard")} : ${standard} ${fr("tarifs.currency")}${period})`;
      const savingText = saving === null
        ? ""
        : ` — ${fr("tarifs.savingsPrefix")} ${saving} ${fr("tarifs.currency")} ${fr(savingSuffix)}`;
      return `${label} : ${amount} ${fr("tarifs.currency")}${period}${standardText}${savingText}`;
    };
    const features = Array.from({ length: plan.featureCount }, (_, index) => texts[`feature${index + 1}`]);
    const facts = [
      texts.tag,
      texts.discount,
      `${texts.factOneLabel} : ${texts.factOne}`,
      `${texts.factTwoLabel} : ${texts.factTwo}`,
      texts.replayTitle,
    ];
    return `<article>
${plan.highlight ? p(fr("tarifs.popularBadge")) : ""}
${h(2, texts.name)}
${textList(facts)}
${p(priceLine(fr("tarifs.billing.monthly"), plan.monthly, plan.standardMonthly, fr("tarifs.perMonth"), plan.savingMonthly, "tarifs.savingsMonthlySuffix"))}
${p(priceLine(fr("tarifs.billing.pack"), plan.pack, plan.standardPack, fr("tarifs.perTwoMonths"), plan.savingPack, "tarifs.savingsPackSuffix"))}
${p(texts.desc)}
${textList(features)}
<p>${link(siteUrl, "/register", texts.cta)}</p>
</article>`;
  });
  const curriculum = formations.map((formation) => {
    const months = pricingCurriculumMonths(formation.weeks);
    const program = months.length
      ? months.map(({ month, phase, weeks }) => `<section>
${h(4, fr(phase ? "tarifs.curriculum.monthWithPhase" : "tarifs.curriculum.month", { number: month, ...(phase ? { phase } : {}) }))}
${textList(weeks.map((week) => week.content || fr("tarifs.curriculum.contentUnavailable")))}
</section>`).join("\n")
      : p(fr("tarifs.curriculum.noWeeks"));
    const formationLink = typeof formation.slug === "string" && formation.slug
      ? `<p>${link(siteUrl, `/formations/${encodeURIComponent(formation.slug)}`, fr("tarifs.curriculum.fullProgram"))}</p>`
      : "";
    return `<article>
${h(3, formation.title)}
${p(formation.duration)}
${formationLink}
${program}
</article>`;
  });
  const main = `<section>
${p(fr("tarifs.badge"))}
${h(1, fr("tarifs.title"))}
${p(fr("tarifs.subtitle"))}
</section>
${plans.join("\n")}
<section>
${h(2, fr("tarifs.curriculum.title"))}
${p(fr("tarifs.curriculum.description"))}
${curriculum.length ? curriculum.join("\n") : p(fr("tarifs.curriculum.empty"))}
</section>`;
  return makePage({
    ...ctx,
    title: PAGE_TEXTS.pricingTitle,
    description: pageDescription(PAGE_TEXTS.pricingDescription),
    crumbs: listCrumbs(fr("nav.pricing"), "/tarifs"),
    main,
  });
}

function aboutPage(ctx) {
  const title = fr("landing.aboutTitle");
  const main = `<section id="about-page">
${h(1, title)}
${p(fr("landing.aboutSub"))}
${h(2, fr("landing.missionLabel"))}
${p(fr("landing.missionText"))}
${h(2, fr("landing.visionLabel"))}
${p(fr("landing.visionText"))}
${[1, 2, 3, 4].map((n) => `${h(3, fr(`landing.aboutCard${n}Title`))}\n${p(fr(`landing.aboutCard${n}Desc`))}`).join("\n")}
</section>`;
  return makePage({
    ...ctx,
    title: titles.dash(title),
    description: pageDescription(fr("landing.aboutSeoDescription")),
    pageType: "AboutPage",
    about: true,
    crumbs: listCrumbs(fr("landing.footerAbout"), "/about"),
    main,
  });
}

function contactPage(ctx) {
  const { siteUrl } = ctx;
  const title = fr("landing.contactTitle");
  const main = `<section>
${p(fr("landing.contactBadge"))}
${h(1, title)}
${p(fr("landing.contactSub"))}
</section>
<section>
${h(2, BRAND_NAME)}
${p(fr("landing.contactSub"))}
${list([
    `${esc(fr("profile.email"))} : ${a(`mailto:${SITE.email}`, SITE.email)}`,
    `${esc(fr("landing.contactPhone"))} : ${a(SITE.phoneHref, SITE.phone)}`,
  ])}
${h(3, fr("landing.mapTitle"))}
${list(SITE.locations.map((place) => external(place.mapUrl, place.text)))}
${list(SITE.socials.map((social) => external(social.url, social.name)))}
</section>`;
  return makePage({
    ...ctx,
    title: titles.dash(title),
    description: pageDescription(fr("landing.contactSeoDescription")),
    pageType: "ContactPage",
    crumbs: listCrumbs(fr("landing.footerContact"), "/contact"),
    main,
  });
}

function testimonialsPage(ctx) {
  const { siteUrl } = ctx;
  const title = fr("nav.testimonials");
  const main = `<section>
${p(title)}
${h(1, title)}
</section>
${testimonialSections(siteUrl, [["landing.testiFormationTitle", "landing.testiFormationSub"], ["landing.testiSummerCampTitle", "landing.testiSummerCampSub"], ["landing.testiPfeTitle", "landing.testiPfeSub"], ["landing.screenshotTestiTitle", "landing.screenshotTestiSub"]])}
<p>${link(siteUrl, "/formations", fr("nav.formations"))}</p>`;
  return makePage({
    ...ctx,
    title: titles.dash(title),
    description: pageDescription(fr("testimonials.seoDescription")),
    crumbs: listCrumbs(title, "/testimonials"),
    main,
  });
}

function guidesPage(ctx) {
  const guides = [1, 2, 3, 4, 5].map((n) => fr(`guides.guide${n}`));
  const main = `<section>
${p(fr("guides.badge"))}
${h(1, fr("guides.title"))}
${p(fr("guides.subtitle"))}
</section>
${guides.map((guide) => `<article>\n${h(3, guide.title)}\n${textList(guide.steps, "ol")}\n</article>`).join("\n")}`;
  return makePage({
    ...ctx,
    title: PAGE_TEXTS.guidesTitle,
    description: pageDescription(PAGE_TEXTS.guidesDescription),
    crumbs: listCrumbs(fr("landing.footerGuides"), "/guides"),
    main,
  });
}

function helpPage(ctx) {
  const faq = [1, 2, 3, 4].map((n) => fr(`aide.faq${n}`));
  const main = `<section>
${p(fr("aide.badge"))}
${h(1, fr("aide.title"))}
${p(fr("aide.subtitle"))}
</section>
${faq.map((item) => `<details open><summary>${esc(item.q)}</summary>${p(item.a)}</details>`).join("\n")}
<section>
${h(2, fr("aide.contactTitle"))}
${p(fr("aide.contactSub"))}
${list([a(`mailto:${SITE.email}`, SITE.email), external(SITE.whatsappUrl, fr("aide.whatsapp"))])}
</section>`;
  return makePage({
    ...ctx,
    title: PAGE_TEXTS.helpTitle,
    description: pageDescription(PAGE_TEXTS.helpDescription),
    crumbs: listCrumbs(fr("landing.footerHelp"), "/aide"),
    main,
  });
}

function hackathonRegisterPage(ctx) {
  const title = fr("hackathon.formTitle");
  const description = fr("hackathon.formHelp");
  return makePage({
    ...ctx,
    title: titles.dash(title),
    description: pageDescription(description),
    robots: NOINDEX_FOLLOW,
    main: `<section>
${p(fr("hackathon.formKicker"))}
${h(1, title)}
${p(description)}
</section>`,
  });
}

function openDoorRegistrationPage(ctx) {
  const title = fr("eventRegistration.openDoorSeoTitle");
  const description = fr("eventRegistration.openDoorSeoDescription");
  return makePage({
    ...ctx,
    title: titles.dash(title),
    description: pageDescription(description),
    robots: NOINDEX_FOLLOW,
    main: `<section>
${h(1, title)}
${p(description)}
</section>`,
  });
}

function legalNoticePage(ctx) {
  const title = fr("mentionsLegales.title");
  const main = `<section>
${p(fr("legal.badge"))}
${h(1, title)}
</section>
${h(2, fr("mentionsLegales.editorTitle"))}
${p(fr("mentionsLegales.editorIntro"))}
${list([
    `<strong>${esc(fr("mentionsLegales.addressLabel"))}</strong> ${esc(SITE.headOffice.text)}`,
    `<strong>${esc(fr("mentionsLegales.phoneLabel"))}</strong> ${esc(SITE.phone)}`,
    `<strong>${esc(fr("mentionsLegales.emailLabel"))}</strong> ${esc(SITE.email)}`,
  ])}
${h(2, fr("mentionsLegales.hostingTitle"))}
${p(fr("mentionsLegales.hostingText"))}
${h(2, fr("mentionsLegales.ipTitle"))}
${p(fr("mentionsLegales.ipText"))}
${h(2, fr("mentionsLegales.contactTitle"))}
${p(fr("mentionsLegales.contactText"))}
${p(fr("legal.updated"))}`;
  return makePage({
    ...ctx,
    title: titles.dash(title),
    description: pageDescription(fr("mentionsLegales.seoDescription")),
    crumbs: listCrumbs(title, "/mentions-legales"),
    main,
  });
}

function privacyPage(ctx) {
  const title = fr("confidentialite.title");
  const items = fr("confidentialite.useItems").map((item) => `<strong>${esc(item.label)}</strong> ${esc(item.text)}`);
  const main = `<section>
${p(fr("legal.badge"))}
${h(1, title)}
</section>
${p(fr("confidentialite.intro"))}
${h(2, fr("confidentialite.collectTitle"))}
${h(3, fr("confidentialite.personalTitle"))}
${p(fr("confidentialite.personalText"))}
${h(3, fr("confidentialite.nonPersonalTitle"))}
${p(fr("confidentialite.nonPersonalText"))}
${h(3, fr("confidentialite.cookiesTitle"))}
${p(fr("confidentialite.cookiesText"))}
${h(2, fr("confidentialite.useTitle"))}
${p(fr("confidentialite.useIntro"))}
${list(items)}
${h(2, fr("confidentialite.protectTitle"))}
${p(fr("confidentialite.protectText"))}
${p(fr("legal.updated"))}`;
  return makePage({
    ...ctx,
    title: titles.dash(title),
    description: pageDescription(fr("confidentialite.seoDescription")),
    crumbs: listCrumbs(title, "/confidentialite"),
    main,
  });
}

function termsPage(ctx) {
  const title = fr("cgu.title");
  const texts = (prefix, count) => Array.from({ length: count }, (_, i) => p(fr(`cgu.${prefix}${i + 1}`))).join("\n");
  const main = `<section>
${p(fr("legal.badge"))}
${h(1, title)}
</section>
${texts("intro", 2)}
${h(2, fr("cgu.accountsTitle"))}
${texts("accountsText", 3)}
${h(2, fr("cgu.linksTitle"))}
${texts("linksText", 3)}
${h(2, fr("cgu.terminationTitle"))}
${texts("terminationText", 4)}
${p(fr("legal.updated"))}`;
  return makePage({
    ...ctx,
    title: titles.dash(title),
    description: pageDescription(fr("cgu.seoDescription")),
    // TermsOfUse : canonicalPath "/cgu" (aussi pour l'ancienne adresse /conditions).
    canonicalPath: "/cgu",
    crumbs: listCrumbs(title, "/cgu"),
    main,
  });
}

function ceremonyPage(ctx) {
  const { siteUrl, data } = ctx;
  const projects = data.ceremonyProjects || [];
  const cards = projects.map((project) => {
    const href = `/ceremonie/${project._id}`;
    const image = pictureOf(project, project.title);
    return `<article>
${image ? `<a href="${esc(absolute(siteUrl, href))}">${imageTag(image)}</a>` : ""}
<h3>${link(siteUrl, href, project.title)}</h3>
${p(project.description ? shorten(project.description, 160) : "")}
<p>${link(siteUrl, href, fr("ceremony.viewDetail"))}</p>
</article>`;
  });
  const main = `<section>
${p(fr("ceremony.badge"))}
${h(1, fr("ceremony.title"))}
${p(fr("ceremony.subtitle"))}
</section>
<section>
${h(2, fr("ceremony.projectsTitle"))}
${cards.length ? cards.join("\n") : p(fr("ceremony.projectsEmpty"))}
<p>${link(siteUrl, "/ceremonie/archives", fr("ceremony.viewArchives"))}</p>
</section>`;
  return makePage({
    ...ctx,
    title: fr("ceremony.seoTitle"),
    description: pageDescription(fr("ceremony.seoDescription")),
    crumbs: listCrumbs(fr("nav.ceremony"), "/ceremonie"),
    main,
  });
}

function ceremonyArchivesPage(ctx) {
  const { siteUrl, data } = ctx;
  const editions = data.ceremonyEditions || [];
  const count = (n) => fr(n === 1 ? "ceremony.archiveProjectCount_one" : "ceremony.archiveProjectCount_other", { count: n });
  const main = `<section>
${p(fr("ceremony.archivesBadge"))}
${h(1, fr("ceremony.archivesTitle"))}
${p(fr("ceremony.archivesSubtitle"))}
</section>
<p>${link(siteUrl, "/ceremonie", fr("ceremony.backToCeremony"))}</p>
${editions.length
    ? list(editions.map((edition) => `${link(siteUrl, `/ceremonie/archives/${edition.edition}`, fr("ceremony.editionLabel", { edition: edition.edition }))} — ${esc(count(edition.projectCount))}`))
    : p(fr("ceremony.archivesEmpty"))}`;
  return makePage({
    ...ctx,
    title: PAGE_TEXTS.ceremonyArchivesTitle,
    description: pageDescription(PAGE_TEXTS.ceremonyArchivesDescription),
    crumbs: [HOME_CRUMB(), { name: fr("nav.ceremony"), path: "/ceremonie" }, { name: fr("ceremony.archivesTitle"), path: "/ceremonie/archives" }],
    main,
  });
}

function studentWorkCard(siteUrl, work, kind) {
  const href = `${STUDENT_WORK_PAGES[kind].path}/${work._id}`;
  const image = pictureOf(work, work.title);
  return `<article>
${image ? `<a href="${esc(absolute(siteUrl, href))}">${imageTag(image)}</a>` : ""}
${p(studentWorkBadge(work, kind))}
<h2>${link(siteUrl, href, work.title)}</h2>
${p([work.university, work.year].filter(Boolean).join(" · ") || fr("studentWorks.metaUnavailable"))}
${p(work.company)}
${p(work.domain)}
${textList((work.technologies || []).slice(0, 6))}
${p(work.summary)}
<p>${link(siteUrl, href, fr("studentWorks.readMore"))}</p>
</article>`;
}

export const STUDENT_WORK_PAGES = Object.freeze({
  presentation: {
    path: "/presentations-pfe",
    titleKey: "studentWorks.presentationsTitle",
    seoTitleKey: "studentWorks.presentationsSeoTitle",
    descriptionKey: "studentWorks.presentationsDescription",
    emptyKey: "studentWorks.presentationsEmpty",
    crumbKey: "landing.footerPresentations",
  },
  report: {
    path: "/rapports-stage-pfe",
    titleKey: "studentWorks.reportsTitle",
    seoTitleKey: "studentWorks.reportsSeoTitle",
    descriptionKey: "studentWorks.reportsDescription",
    emptyKey: "studentWorks.reportsEmpty",
    crumbKey: "landing.footerReports",
  },
});

function studentWorkBadge(work, kind) {
  if (kind === "presentation") return fr("studentWorks.presentationBadge");
  return work.reportType === "stage" ? fr("studentWorks.internshipReport") : fr("studentWorks.pfeReport");
}

function studentWorksPage(ctx, kind) {
  const { siteUrl, data } = ctx;
  const config = STUDENT_WORK_PAGES[kind];
  const works = (data.studentWorks || []).filter((work) => work.kind === kind);
  const main = `<section>
<p>${link(siteUrl, "/formations", fr("studentWorks.ourWork"))}</p>
${h(1, fr(config.titleKey))}
${p(fr(config.descriptionKey))}
</section>
${works.length
    ? works.map((work) => studentWorkCard(siteUrl, work, kind)).join("\n")
    : `${h(2, fr("studentWorks.noPublished"))}\n${p(fr(config.emptyKey))}`}`;
  const url = absolute(siteUrl, config.path);
  return makePage({
    ...ctx,
    title: fr(config.seoTitleKey),
    description: pageDescription(fr(config.descriptionKey)),
    canonicalPath: config.path,
    pageType: "CollectionPage",
    crumbs: listCrumbs(fr(config.crumbKey), config.path),
    nodes: [itemListNode(url, works.map((work) => ({ url: absolute(siteUrl, `${config.path}/${work._id}`), name: work.title })))],
    mainEntityId: `${url}#itemlist`,
    main,
  });
}

/* ═════════════════════════ Pages de détail ═════════════════════════════ */

// Contenu introuvable ou non public : noindex, titre de la page React.
function missingPage(ctx, { title = DEFAULT_HEAD.title, description = DEFAULT_HEAD.description, message = "", backPath, backLabel } = {}) {
  const { siteUrl } = ctx;
  return makePage({
    ...ctx,
    title,
    description: pageDescription(description),
    robots: NOINDEX_FOLLOW,
    main: `${h(1, message || title)}${backPath ? `\n<p>${link(siteUrl, backPath, backLabel)}</p>` : ""}`,
  });
}

function groupWeeksByPhase(weeks) {
  const groups = new Map();
  for (const week of weeks) {
    const phase = (typeof week.phase === "string" && week.phase.trim()) || fr("formationDetail.monthFallback", { n: Math.ceil(week.week / 4) });
    if (!groups.has(phase)) groups.set(phase, []);
    groups.get(phase).push(week);
  }
  return groups;
}

function weekGroupsHtml(weeks) {
  return [...groupWeeksByPhase(weeks).entries()].map(([phase, items]) => `${h(3, phase)}
${list(items.map((week) => [
    `${esc(fr("formationDetail.week"))} ${esc(week.week)}`,
    week.videoTitle ? esc(week.videoTitle) : "",
    esc(week.content || ""),
  ].filter(Boolean).join(" — ")))}`).join("\n");
}

const ACCOMPANIMENT_KEYS = ["feat_experts", "feat_coaching", "feat_followup", "feat_qa", "feat_exercises", "feat_eval", "feat_support"];

function formationPage(ctx) {
  const { siteUrl, data, route } = ctx;
  const formation = data.formation;
  if (!formation) {
    return missingPage(ctx, {
      title: titles.missing("formationDetail.notFound"),
      message: fr("formationDetail.notFound"),
      backPath: "/formations",
      backLabel: fr("nav.formations"),
    });
  }
  const path = `/formations/${route.param}`;
  const url = absolute(siteUrl, path);
  const name = displayedFormationTitle(formation.title);
  const image = formationImage({ siteUrl, formation, alt: name });
  const weeks = Array.isArray(formation.weeks) ? formation.weeks : [];
  const supervision = Array.isArray(formation.supervision) ? formation.supervision : [];
  const learn = [...weeks].sort((x, y) => x.week - y.week).slice(0, 6).map((week) => week.content).filter(Boolean);
  const techs = (formation.technologies || []).map((slug) => TECH_LABELS[slug]).filter(Boolean);
  const features = formation.features?.length ? formation.features : ACCOMPANIMENT_KEYS.map((key) => fr(`formationDetail.${key}`));
  const prices = [
    ["formationDetail.priceOnsite", formation.price?.onsite],
    ["formationDetail.priceOnline", formation.price?.online],
    ["formationDetail.priceRecordings", formation.price?.recordings],
  ].filter(([, value]) => value);
  const faq = (formation.faq || []).filter((item) => item?.question && item?.answer);
  const main = `<article>
${formation.certificate ? p(`${fr("formationDetail.certificate")} : ${fr("formationDetail.certificateYes")}`) : ""}
${h(1, name)}
${p(formation.description)}
${textList([
    formation.level ? `${fr("formationDetail.level")} : ${formation.level}` : "",
    formation.duration,
    formation.mode,
  ])}
${image ? imageTag(image, { loading: "eager" }) : ""}
${list(prices.map(([key, value]) => `${esc(fr(key))} : ${esc(value)}`))}
${learn.length ? `${h(2, fr("formationDetail.whatYouWillLearn"))}\n${textList(learn)}` : ""}
${techs.length ? `${h(2, fr("formationDetail.technologiesTitle"))}\n${textList(techs)}` : ""}
${h(2, fr("formationDetail.formationIncludes"))}
${textList([
    weeks.length ? fr("formationDetail.includeVideoSessions") : "",
    fr("formationDetail.includeMobileDesktop"),
    formation.certificate ? fr("formationDetail.includeCertificate") : "",
    fr("formationDetail.includeCoaching"),
  ])}
${weeks.length ? `${h(2, fr("formationDetail.curriculum"))}\n${p(fr("formationDetail.curriculumSubtitle"))}\n${weekGroupsHtml(weeks)}` : ""}
${supervision.length ? `${h(2, fr("formationDetail.supervision"))}\n${p(fr("formationDetail.supervisionSubtitle"))}\n${weekGroupsHtml(supervision)}` : ""}
${h(2, fr("formationDetail.accompaniment"))}
${p(fr("formationDetail.accompanimentSubtitle"))}
${textList(features)}
${faq.length ? `${h(2, fr("formationDetail.faq"))}\n${p(fr("formationDetail.faqSubtitle"))}\n${faq.map((item) => `<details open><summary>${esc(item.question)}</summary>${textBlock(item.answer)}</details>`).join("\n")}` : ""}
<p>${link(siteUrl, "/formations", fr("nav.formations"))}</p>
</article>`;
  const description = formation.description
    ? pageDescription(truncateForSEO(formation.description))
    : pageDescription(fr("formations.seoDescription"));
  return makePage({
    ...ctx,
    title: titles.dash(formation.title),
    description,
    canonicalPath: path,
    image,
    crumbs: [HOME_CRUMB(), { name: fr("nav.formations"), path: "/formations" }, { name, path }],
    nodes: [courseNode({ siteUrl, url, formation, name, image: imageUrl(image) })],
    mainEntityId: `${url}#course`,
    main,
  });
}

function offerPage(ctx) {
  const { siteUrl, data, route } = ctx;
  if (!data.offer) {
    return missingPage(ctx, {
      title: titles.missing("offers.offerNotFound", { separator: " | " }),
      message: fr("offers.offerNotFound"),
      backPath: "/offers",
      backLabel: fr("offers.backToOffers"),
    });
  }
  const offer = localizeOfferFr(data.offer);
  const path = `/offers/${route.param}`;
  const description = String(offer.description || "");
  const info = [
    [fr("offers.typeLabel"), offer.type],
    [fr("offers.cityPlaceholder").replace("...", ""), offer.location],
    [fr("offers.durationLabel"), offer.duration],
    [fr("offers.domainLabel"), offer.domain],
    [fr("offers.internsLabel"), offer.nbrInterns],
  ].filter(([, value]) => value);
  // Le nom d'entreprise n'est pas repris : c'est souvent l'ancienne marque dans les données.
  const main = `<article>
${p(offer.type)}
${h(1, offer.title)}
${textList([offer.location, offer.duration, offer.domain])}
${description ? `${h(2, fr("offers.aboutJob"))}\n${description.split("\n").filter(Boolean).map((line) => p(line)).join("\n")}` : ""}
${offer.skills?.length ? `${h(2, fr("offers.skills"))}\n${textList(offer.skills)}` : ""}
${h(2, fr("offers.stageInfo"))}
<dl>${info.map(([label, value]) => `<dt>${esc(label)}</dt><dd>${esc(value)}</dd>`).join("")}</dl>
<p>${link(siteUrl, "/offers", fr("offers.backToOffers"))}</p>
</article>`;
  return makePage({
    ...ctx,
    title: titles.offer(offer.title),
    description: description ? pageDescription(truncateForSEO(description)) : pageDescription(fr("offers.seoDescription")),
    // Offre désactivée : la page reste lisible par son adresse, mais n'est pas indexée.
    robots: data.offerPublic === false ? NOINDEX_FOLLOW : "",
    canonicalPath: path,
    crumbs: [HOME_CRUMB(), { name: fr("nav.offers"), path: "/offers" }, { name: offer.title, path }],
    main,
  });
}

function eventPage(ctx) {
  const { siteUrl, data, route } = ctx;
  const event = data.event;
  if (!event) {
    return missingPage(ctx, {
      title: titles.missing("events.notFound"),
      description: fr("events.seoDescription"),
      message: fr("events.notFound"),
      backPath: "/events",
      backLabel: fr("events.back"),
    });
  }
  const path = `/events/${route.param}`;
  const url = absolute(siteUrl, path);
  const image = eventImage(siteUrl, event);
  const timeZone = event.timezone || "Africa/Tunis";
  const mode = fr("events.modes")[event.mode];
  const main = `<article>
<p>${link(siteUrl, "/events", fr("events.back"))}</p>
${p(event.category)}
${h(1, event.title)}
${event.status === "cancelled" ? p(fr("events.cancelledMessage")) : ""}
${image ? imageTag(image, { loading: "eager" }) : ""}
<dl>
<dt>${esc(fr("events.dateLabel"))}</dt><dd>${timeTag(event.startsAt, formatDateFr(event.startsAt, { dateStyle: "full", timeZone }))}</dd>
<dt>${esc(fr("events.timeLabel"))}</dt><dd>${esc(formatTimeFr(event.startsAt, { timeZone }))}</dd>
${event.location ? `<dt>${esc(fr("events.locationLabel"))}</dt><dd>${external(mapsUrl(event.location), event.location)}</dd>` : ""}
${mode ? `<dt>${esc(fr("events.modeLabel"))}</dt><dd>${esc(mode)}</dd>` : ""}
</dl>
${h(2, fr("events.descriptionLabel"))}
${textBlock(event.description)}
</article>`;
  return makePage({
    ...ctx,
    title: titles.dash(event.title),
    description: event.description ? pageDescription(truncateForSEO(event.description)) : pageDescription(fr("events.seoDescription")),
    canonicalPath: path,
    image,
    crumbs: [HOME_CRUMB(), { name: fr("nav.events"), path: "/events" }, { name: event.title, path }],
    nodes: [eventNode({ siteUrl, url, event, image: imageUrl(image) })],
    mainEntityId: `${url}#event`,
    main,
  });
}

function newsPage(ctx) {
  const { siteUrl, data, route } = ctx;
  const article = data.article;
  if (!article) {
    // Identifiant mal formé : l'API répond 400, la page garde le titre de la liste.
    const invalid = data.invalidId === true;
    return missingPage(ctx, {
      title: invalid ? fr("news.seoTitle") : titles.missing("news.notFoundTitle"),
      description: fr("news.seoDescription"),
      message: fr("news.notFoundTitle"),
      backPath: "/blog",
      backLabel: fr("news.back"),
    });
  }
  const path = `/blog/${route.param}`;
  const url = absolute(siteUrl, path);
  const image = contentImage({ siteUrl, value: article.image, kind: "news", id: article._id, alt: article.title });
  const description = pageDescription(truncateForSEO(article.metaDescription || article.excerpt || article.content || article.title));
  const faq = (Array.isArray(article.faq) ? article.faq : []).filter((item) => item?.question && item?.answer);
  const md = (text) => markdownToHtml(text, { siteUrl });
  const main = `<article>
${image ? imageTag(image, { loading: "eager" }) : ""}
<p>${link(siteUrl, "/blog", fr("news.back"))}</p>
${p(article.category)}
${h(1, article.title)}
${timeTag(article.publishedAt, formatDateFr(article.publishedAt))}
${p(article.excerpt)}
${article.content ? md(article.content) : ""}
${article.conclusion ? `<section>\n${h(2, fr("news.conclusion"))}\n${md(article.conclusion)}\n</section>` : ""}
${article.ctaLabel && isSafeContentUrl(article.ctaUrl) ? `<p>${link(siteUrl, article.ctaUrl.trim(), article.ctaLabel)}</p>` : ""}
${faq.length ? `<section>\n${h(2, fr("news.faq"))}\n${faq.map((item) => `<details open><summary>${esc(item.question)}</summary>${md(item.answer)}</details>`).join("\n")}\n</section>` : ""}
</article>`;
  return makePage({
    ...ctx,
    title: titles.news(article),
    description,
    canonicalPath: path,
    ogType: "article",
    image,
    crumbs: [HOME_CRUMB(), { name: fr("nav.news"), path: "/blog" }, { name: article.title, path }],
    nodes: [blogPostingNode({ siteUrl, url, article, description, image: imageUrl(image) })],
    mainEntityId: `${url}#article`,
    main,
  });
}

function ceremonyProjectPage(ctx) {
  const { siteUrl, data, route } = ctx;
  const project = data.ceremonyProject;
  if (!project) {
    return missingPage(ctx, { message: fr("ceremony.projectNotFound"), backPath: "/ceremonie", backLabel: fr("ceremony.backToList") });
  }
  const path = `/ceremonie/${route.param}`;
  const image = contentImage({ siteUrl, value: project.coverImage, kind: "ceremony", id: project._id, alt: project.title });
  // Ni auteur, ni équipe, ni liens personnels (noms d'étudiants).
  const main = `<article>
<p>${link(siteUrl, "/ceremonie", fr("ceremony.backToList"))}</p>
${image ? imageTag(image, { loading: "eager" }) : ""}
${h(1, project.title)}
${textBlock(project.description)}
${textList(project.technologies || [])}
</article>`;
  return makePage({
    ...ctx,
    title: titles.ceremonyProject(project.title),
    description: project.description ? pageDescription(truncateForSEO(project.description)) : pageDescription(fr("ceremony.seoDescription")),
    canonicalPath: path,
    image,
    crumbs: [HOME_CRUMB(), { name: fr("nav.ceremony"), path: "/ceremonie" }, { name: project.title, path }],
    main,
  });
}

function ceremonyEditionPage(ctx) {
  const { siteUrl, data, route } = ctx;
  const edition = route.param;
  const projects = data.editionProjects || [];
  const title = ceremonyEditionTitle(edition);
  const description = pageDescription(ceremonyEditionDescription(edition));
  const main = `<section>
${p(fr("ceremony.archivesBadge"))}
${h(1, fr("ceremony.editionLabel", { edition }))}
${p(fr("ceremony.archiveDetailSubtitle"))}
</section>
<p>${link(siteUrl, "/ceremonie/archives", fr("ceremony.backToArchives"))}</p>
${projects.map((project) => `<article>\n${h(3, project.title)}\n${p(project.description ? shorten(project.description, 160) : "")}\n${textList(project.technologies || [])}\n</article>`).join("\n")}`;
  if (!projects.length) return makePage({ ...ctx, title, description, robots: NOINDEX_FOLLOW, main });
  const path = `/ceremonie/archives/${edition}`;
  return makePage({
    ...ctx,
    title,
    description,
    canonicalPath: path,
    crumbs: [HOME_CRUMB(), { name: fr("nav.ceremony"), path: "/ceremonie" }, { name: fr("ceremony.archivesTitle"), path: "/ceremonie/archives" }, { name: fr("ceremony.editionLabel", { edition }), path }],
    main,
  });
}

function studentWorkPage(ctx, kind) {
  const { siteUrl, data, route } = ctx;
  const config = STUDENT_WORK_PAGES[kind];
  const work = data.studentWork?.kind === kind ? data.studentWork : null;
  if (!work) {
    return missingPage(ctx, {
      title: fr("studentWorks.notFoundTitle"),
      message: fr("studentWorks.notFoundTitle"),
      backPath: config.path,
      backLabel: fr("studentWorks.backToList"),
    });
  }
  const path = `${config.path}/${route.param}`;
  const url = absolute(siteUrl, path);
  const image = contentImage({ siteUrl, value: work.thumbnail, kind: "work", id: work._id, alt: work.title });
  // Jamais l'adresse du fichier (privée) : lien vers la page qui l'affiche.
  const main = `<article>
<p>${link(siteUrl, config.path, fr("studentWorks.backToList"))}</p>
${p(studentWorkBadge(work, kind))}
${h(1, work.title)}
${textList([work.university, work.year ? String(work.year) : "", work.company, work.domain])}
${work.technologies?.length ? `${h(2, fr("studentWorks.technologies"))}\n${textList(work.technologies)}` : ""}
${image ? imageTag(image, { loading: "eager" }) : ""}
${textBlock(work.summary)}
<p>${link(siteUrl, path, fr("studentWorks.readMore"))}</p>
</article>`;
  return makePage({
    ...ctx,
    title: titles.studentWork(work.title),
    description: pageDescription(truncateForSEO(work.summary || fr(config.descriptionKey))),
    canonicalPath: path,
    image,
    crumbs: [HOME_CRUMB(), { name: fr(config.crumbKey), path: config.path }, { name: work.title, path }],
    nodes: [studentWorkNode({ siteUrl, url, work, image: imageUrl(image) })],
    mainEntityId: `${url}#document`,
    main,
  });
}

/* ═════════════════════════ Pages privées et 404 ═════════════════════════ */

// Pages de compte : titre de la page React, jamais indexées.
const PRIVATE_TITLES = {
  login: () => titles.dash(fr("nav.signIn")),
  register: () => titles.dash(fr("register.title")),
  forgotPassword: () => titles.dash(fr("forgotPassword.title")),
  resetPassword: () => titles.dash(fr("resetPassword.title")),
  verifyEmail: () => titles.dash(fr("verifyEmail.title")),
  unsubscribe: () => titles.dash(fr("landing.unsubscribeTitle")),
  eventFeedbackPreview: () => PAGE_TEXTS.eventFeedbackPreviewTitle,
};

function privatePage(ctx) {
  const { route } = ctx;
  const title = PRIVATE_TITLES[route.kind]?.() || DEFAULT_HEAD.title;
  const description = route.kind === "unsubscribe" ? fr("landing.unsubscribeDescription") : DEFAULT_HEAD.description;
  return makePage({ ...ctx, title, description: pageDescription(description), robots: NOINDEX_FOLLOW, main: h(1, title) });
}

function notFoundPage(ctx) {
  const { siteUrl } = ctx;
  return makePage({
    ...ctx,
    title: titles.dash(fr("notFound.title")),
    description: pageDescription(fr("notFound.subtitle")),
    robots: NOINDEX_FOLLOW,
    main: `${h(1, fr("notFound.title"))}\n${p(fr("notFound.subtitle"))}\n<p>${link(siteUrl, "/", fr("notFound.backHome"))}</p>`,
  });
}

// /index.html (précache du service worker) : valeurs par défaut du site, sans canonique.
function defaultPage(ctx) {
  const { siteUrl } = ctx;
  const page = {
    title: DEFAULT_HEAD.title,
    description: DEFAULT_HEAD.description,
    robots: "",
    canonicalPath: null,
    ogType: "website",
    image: defaultImage(siteUrl),
    jsonLdPath: ctx.route.path,
    jsonLd: graph([organizationNode(siteUrl)]),
    main: `${h(1, BRAND_NAME)}\n${p(fr("landing.footerTagline"))}`,
  };
  return page;
}

/* ── Données nécessaires à chaque route (chargées par le service) ─────────── */
export const ROUTE_DATA = Object.freeze({
  home: ["formations", "news"],
  formations: ["formations"],
  pricing: ["formations"],
  pfePack: ["formations"],
  summerCamp: ["formations"],
  offers: ["offers"],
  events: ["events"],
  blog: ["news"],
  ceremony: ["ceremonyProjects"],
  ceremonyArchives: ["ceremonyEditions"],
  presentations: ["studentWorks"],
  reports: ["studentWorks"],
});

const BUILDERS = {
  home: homePage,
  formations: formationsPage,
  pfePack: (ctx) => programPage(ctx, "pfePack"),
  summerCamp: (ctx) => programPage(ctx, "summerCamp"),
  offers: offersPage,
  events: eventsPage,
  openDoorRegistration: openDoorRegistrationPage,
  blog: blogPage,
  pricing: pricingPage,
  about: aboutPage,
  contact: contactPage,
  testimonials: testimonialsPage,
  guides: guidesPage,
  help: helpPage,
  hackathonRegister: hackathonRegisterPage,
  legalNotice: legalNoticePage,
  privacy: privacyPage,
  terms: termsPage,
  ceremony: ceremonyPage,
  ceremonyArchives: ceremonyArchivesPage,
  presentations: (ctx) => studentWorksPage(ctx, "presentation"),
  reports: (ctx) => studentWorksPage(ctx, "report"),
  formation: formationPage,
  offer: offerPage,
  event: eventPage,
  news: newsPage,
  ceremonyProject: ceremonyProjectPage,
  ceremonyEdition: ceremonyEditionPage,
  presentation: (ctx) => studentWorkPage(ctx, "presentation"),
  report: (ctx) => studentWorkPage(ctx, "report"),
  default: defaultPage,
  notFound: notFoundPage,
};

/* Page SEO d'une route (voir matchSeoRoute) à partir des données chargées.
   → { title, description, robots, canonicalPath, ogType, image, jsonLd,
       jsonLdPath, main } */
export function buildSeoPage(route, data = {}, { siteUrl } = {}) {
  const ctx = { siteUrl, route, data };
  if (route.private) return privatePage(ctx);
  const builder = BUILDERS[route.kind] || notFoundPage;
  return builder(ctx);
}
