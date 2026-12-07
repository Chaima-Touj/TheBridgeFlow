/* Données structurées schema.org (JSON-LD, un seul @graph par page) du rendu
   SEO serveur. Uniquement des données réelles du site : textes de fr.json,
   coordonnées du pied de page, contenus publics de la base. Jamais de nom
   d'étudiant, ni de note, d'identifiant légal ou de date de création (ils
   n'existent pas). Fonctions PURES, testées dans tests/structuredData.test.js. */
import { SITE, fr } from "./seoContent.fr.js";
import { isoDateTime, toPlainText, truncateText, tunisDateTime } from "./seoText.js";

const SCHEMA = "https://schema.org";
// Longueur maximale conseillée par Google pour le titre d'un article.
export const HEADLINE_MAX = 110;

export const siteBase = (siteUrl) => String(siteUrl || "").replace(/\/+$/, "");
export const organizationId = (siteUrl) => `${siteBase(siteUrl)}/#organization`;
export const websiteId = (siteUrl) => `${siteBase(siteUrl)}/#website`;
const ref = (id) => ({ "@id": id });

const postalAddress = (address) => ({
  "@type": "PostalAddress",
  ...address,
  addressCountry: SITE.country,
});

// Organisation éditrice du site (présente sur toutes les pages).
export function organizationNode(siteUrl) {
  const base = siteBase(siteUrl);
  return {
    "@type": "EducationalOrganization",
    "@id": organizationId(siteUrl),
    name: SITE.name,
    alternateName: [...SITE.alternateNames],
    url: `${base}/`,
    logo: {
      "@type": "ImageObject",
      "@id": `${base}/#logo`,
      url: `${base}${SITE.logo.path}`,
      contentUrl: `${base}${SITE.logo.path}`,
      width: SITE.logo.width,
      height: SITE.logo.height,
      caption: SITE.name,
    },
    image: `${base}${SITE.ogImage.path}`,
    description: fr("landing.footerTagline"),
    email: SITE.email,
    telephone: SITE.phone,
    sameAs: SITE.socials.map((social) => social.url),
    address: postalAddress({
      streetAddress: SITE.headOffice.streetAddress,
      addressLocality: SITE.headOffice.addressLocality,
    }),
    location: SITE.locations.map((place) => ({
      "@type": "Place",
      name: place.name,
      address: postalAddress(place.address),
      hasMap: place.mapUrl,
    })),
  };
}

// Site (page d'accueil uniquement) : nom affiché par les moteurs.
export function websiteNode(siteUrl) {
  return {
    "@type": "WebSite",
    "@id": websiteId(siteUrl),
    name: SITE.name,
    alternateName: [SITE.alternateNames[0]],
    url: `${siteBase(siteUrl)}/`,
    inLanguage: "fr",
    publisher: ref(organizationId(siteUrl)),
  };
}

/* Page web : WebPage, CollectionPage (listes), AboutPage, ContactPage.
   name = titre de la page ; breadcrumb absent sur l'accueil. */
export function webPageNode({ siteUrl, url, type = "WebPage", name, description, breadcrumb = false, image, mainEntityId, about = false }) {
  const node = {
    "@type": type,
    "@id": `${url}#webpage`,
    url,
    name,
    description,
    inLanguage: "fr",
    isPartOf: ref(websiteId(siteUrl)),
  };
  if (breadcrumb) node.breadcrumb = ref(`${url}#breadcrumb`);
  if (image) node.primaryImageOfPage = { "@type": "ImageObject", url: image };
  if (mainEntityId) node.mainEntity = ref(mainEntityId);
  if (about) node.about = ref(organizationId(siteUrl));
  return node;
}

// Fil d'Ariane : [{ name, url }] dans l'ordre (Accueil → rubrique → élément).
export function breadcrumbNode(url, crumbs) {
  return {
    "@type": "BreadcrumbList",
    "@id": `${url}#breadcrumb`,
    itemListElement: crumbs.map((crumb, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: crumb.name,
      item: crumb.url,
    })),
  };
}

// Liste des éléments affichés par une page de liste : [{ url, name }].
export function itemListNode(url, items) {
  return {
    "@type": "ItemList",
    "@id": `${url}#itemlist`,
    numberOfItems: items.length,
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      url: item.url,
      name: item.name,
    })),
  };
}

/* Prix affiché d'une formation (« 490 DT/Mois ») → montant mensuel en dinars ;
   null si le texte n'a pas exactement cette forme (rien n'est deviné). */
export function parseMonthlyPrice(value) {
  const match = /^\s*(\d{1,6}(?:[.,]\d{1,3})?)\s*(?:DT|TND|dinars?)\s*\/\s*mois\s*$/i.exec(String(value ?? ""));
  if (!match) return null;
  const amount = Number(match[1].replace(",", "."));
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

const COURSE_MODES = { Hybride: "Blended", "En ligne": "Online", "Présentiel": "Onsite" };

// Formation : Course avec son déroulement et les 3 formules affichées.
export function courseNode({ siteUrl, url, formation, name, image }) {
  const prices = [
    ["onsite", "formationDetail.priceOnsite"],
    ["online", "formationDetail.priceOnline"],
    ["recordings", "formationDetail.priceRecordings"],
  ].flatMap(([key, labelKey]) => {
    const amount = parseMonthlyPrice(formation?.price?.[key]);
    if (amount === null) return [];
    return [{
      "@type": "Offer",
      category: fr(labelKey),
      price: amount,
      priceCurrency: "TND",
      url,
      priceSpecification: {
        "@type": "UnitPriceSpecification",
        price: amount,
        priceCurrency: "TND",
        unitCode: "MON",
        unitText: "Mois",
      },
    }];
  });
  const instance = { "@type": "CourseInstance" };
  if (COURSE_MODES[formation?.mode]) instance.courseMode = COURSE_MODES[formation.mode];
  if (formation?.duration) instance.courseWorkload = String(formation.duration);
  const node = {
    "@type": "Course",
    "@id": `${url}#course`,
    name,
    description: toPlainText(formation?.description) || undefined,
    url,
    inLanguage: "fr",
    provider: ref(organizationId(siteUrl)),
    hasCourseInstance: [instance],
  };
  if (image) node.image = image;
  if (prices.length) node.offers = prices;
  return node;
}

const EVENT_MODES = {
  online: "https://schema.org/OnlineEventAttendanceMode",
  onsite: "https://schema.org/OfflineEventAttendanceMode",
  hybrid: "https://schema.org/MixedEventAttendanceMode",
};
const MAPS_URL = /^https:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|(?:www\.)?google\.[a-z.]+\/maps|maps\.google\.[a-z.]+)(?:[/?#]|$)/i;

/* Lieu physique d'un événement : texte libre → nom du lieu ; lien Google
   Maps → hasMap (et le lieu du pied de page s'il s'agit d'un de nos 3 liens). */
export function eventPlace(location) {
  const text = String(location ?? "").trim();
  if (!text) return null;
  if (/^https?:\/\//i.test(text)) {
    if (!MAPS_URL.test(text)) return null;
    const known = SITE.locations.find((place) => place.mapUrl === text.replace(/\/+$/, ""));
    return known
      ? { "@type": "Place", name: known.name, address: postalAddress(known.address), hasMap: known.mapUrl }
      : { "@type": "Place", hasMap: text };
  }
  return { "@type": "Place", name: text };
}

export function eventNode({ siteUrl, url, event, image }) {
  const mode = EVENT_MODES[event?.mode] ? event.mode : null;
  const locations = [];
  if (mode === "online" || mode === "hybrid") locations.push({ "@type": "VirtualLocation", url });
  if (mode !== "online") {
    const place = eventPlace(event?.location);
    if (place) locations.push(place);
  }
  const node = {
    "@type": "Event",
    "@id": `${url}#event`,
    name: event?.title,
    description: truncateText(event?.description, 5000) || undefined,
    startDate: tunisDateTime(event?.startsAt) || undefined,
    endDate: tunisDateTime(event?.endsAt) || undefined,
    eventStatus: event?.status === "cancelled" ? `${SCHEMA}/EventCancelled` : `${SCHEMA}/EventScheduled`,
    url,
    inLanguage: "fr",
    organizer: ref(organizationId(siteUrl)),
  };
  if (mode) node.eventAttendanceMode = EVENT_MODES[mode];
  if (locations.length) node.location = locations.length === 1 ? locations[0] : locations;
  if (image) node.image = [image];
  return node;
}

// Actualité : BlogPosting (auteur et éditeur = l'organisation).
export function blogPostingNode({ siteUrl, url, article, description, image }) {
  const node = {
    "@type": "BlogPosting",
    "@id": `${url}#article`,
    headline: truncateText(article?.title, HEADLINE_MAX),
    description,
    url,
    inLanguage: "fr",
    datePublished: isoDateTime(article?.publishedAt) || undefined,
    dateModified: isoDateTime(article?.updatedAt || article?.publishedAt) || undefined,
    author: ref(organizationId(siteUrl)),
    publisher: ref(organizationId(siteUrl)),
    mainEntityOfPage: ref(`${url}#webpage`),
  };
  if (article?.category) node.articleSection = article.category;
  if (image) node.image = [image];
  return node;
}

// Présentation PFE ou rapport (jamais le fichier privé ni de nom d'étudiant).
export function studentWorkNode({ siteUrl, url, work, image }) {
  const node = {
    "@type": work?.kind === "presentation" ? "PresentationDigitalDocument" : "Report",
    "@id": `${url}#document`,
    name: work?.title,
    url,
    inLanguage: "fr",
    publisher: ref(organizationId(siteUrl)),
  };
  if (work?.summary) node.description = toPlainText(work.summary);
  if (Array.isArray(work?.technologies) && work.technologies.length) node.keywords = work.technologies.join(", ");
  if (work?.domain) node.about = { "@type": "Thing", name: work.domain };
  if (Number.isInteger(work?.year)) node.dateCreated = String(work.year);
  if (image) node.image = image;
  return node;
}

// Retire les champs undefined (JSON propre, comparaison simple dans les tests).
export function graph(nodes) {
  return {
    "@context": SCHEMA,
    "@graph": JSON.parse(JSON.stringify(nodes.filter(Boolean))),
  };
}
