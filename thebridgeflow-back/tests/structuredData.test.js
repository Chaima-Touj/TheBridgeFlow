import test from "node:test";
import assert from "node:assert/strict";
import {
  HEADLINE_MAX, blogPostingNode, breadcrumbNode, courseNode, eventNode, eventPlace, graph, itemListNode,
  organizationNode, parseMonthlyPrice, studentWorkNode, webPageNode, websiteNode,
} from "../utils/structuredData.js";

const SITE = "https://9antra.tn";
const ORG = { "@id": `${SITE}/#organization` };

test("organization: name, real contact data, logo, social profiles, 3 places, nothing invented", () => {
  const org = organizationNode(`${SITE}/`);
  assert.equal(org["@type"], "EducationalOrganization");
  assert.equal(org["@id"], `${SITE}/#organization`);
  assert.equal(org.name, "9antra.tn");
  assert.deepEqual(org.alternateName, ["9antra", "9antra.tn — The Bridge"]);
  assert.equal(org.url, `${SITE}/`);
  assert.deepEqual(org.logo, { "@type": "ImageObject", "@id": `${SITE}/#logo`, url: `${SITE}/pwa-512x512.png`, contentUrl: `${SITE}/pwa-512x512.png`, width: 512, height: 512, caption: "9antra.tn" });
  assert.equal(org.image, `${SITE}/og-default.png`);
  assert.equal(org.email, "contact@9antra.tn");
  assert.equal(org.telephone, "+216 58 840 064");
  assert.deepEqual(org.sameAs, [
    "https://www.facebook.com/9antra.tn",
    "https://www.linkedin.com/company/9antra-tn-the-bridge/",
    "https://www.instagram.com/9antra.tn_the_bridge/",
    "https://www.youtube.com/@9antra.tn_the_bridge",
  ]);
  assert.deepEqual(org.address, { "@type": "PostalAddress", streetAddress: "Level 1", addressLocality: "Lac 1, Tunis", addressCountry: "TN" });
  assert.deepEqual(org.location.map((place) => place.name), ["FIQR Coworking Space", "Level 1", "Rockets"]);
  assert.ok(org.location.every((place) => place.hasMap.startsWith("https://maps.app.goo.gl/")));
  for (const field of ["foundingDate", "legalName", "taxID", "aggregateRating", "review"]) assert.equal(org[field], undefined, field);
  assert.doesNotMatch(JSON.stringify(org), /TheBridgeFlow|BeeCoders|Qantra/i);
});

test("website, web page, breadcrumb and item list nodes", () => {
  assert.deepEqual(websiteNode(SITE), { "@type": "WebSite", "@id": `${SITE}/#website`, name: "9antra.tn", alternateName: ["9antra"], url: `${SITE}/`, inLanguage: "fr", publisher: ORG });
  const pageNode = webPageNode({ siteUrl: SITE, url: `${SITE}/x`, type: "CollectionPage", name: "N", description: "D", breadcrumb: true, image: `${SITE}/i.png`, mainEntityId: `${SITE}/x#itemlist` });
  assert.equal(pageNode["@id"], `${SITE}/x#webpage`);
  assert.deepEqual(pageNode.breadcrumb, { "@id": `${SITE}/x#breadcrumb` });
  assert.deepEqual(pageNode.primaryImageOfPage, { "@type": "ImageObject", url: `${SITE}/i.png` });
  assert.deepEqual(pageNode.mainEntity, { "@id": `${SITE}/x#itemlist` });
  assert.equal(webPageNode({ siteUrl: SITE, url: `${SITE}/`, name: "N" }).breadcrumb, undefined);
  assert.deepEqual(breadcrumbNode(`${SITE}/x`, [{ name: "Accueil", url: `${SITE}/` }, { name: "X", url: `${SITE}/x` }]).itemListElement[1], { "@type": "ListItem", position: 2, name: "X", item: `${SITE}/x` });
  const list = itemListNode(`${SITE}/blog`, [{ url: `${SITE}/blog/1`, name: "A" }]);
  assert.equal(list.numberOfItems, 1);
  assert.deepEqual(list.itemListElement, [{ "@type": "ListItem", position: 1, url: `${SITE}/blog/1`, name: "A" }]);
});

test("parseMonthlyPrice only accepts clean monthly prices", () => {
  assert.equal(parseMonthlyPrice("490 DT/Mois"), 490);
  assert.equal(parseMonthlyPrice(" 150 dt / mois "), 150);
  assert.equal(parseMonthlyPrice("1 200,5 DT/Mois"), null);
  assert.equal(parseMonthlyPrice("99,5 TND/mois"), 99.5);
  for (const value of ["", null, "Gratuit", "490 DT", "490 €/Mois", "0 DT/Mois", "DT/Mois"]) assert.equal(parseMonthlyPrice(value), null, String(value));
});

test("course: mode, workload, 3 monthly offers with the page labels, provider", () => {
  const url = `${SITE}/formations/devops`;
  const course = courseNode({
    siteUrl: SITE, url, name: "DevOps", image: `${SITE}/images/formations/devops.webp`,
    formation: { description: "**Docker** et Kubernetes", mode: "Hybride", duration: "2 mois", price: { onsite: "490 DT/Mois", online: "390 DT/Mois", recordings: "" } },
  });
  assert.equal(course.description, "Docker et Kubernetes");
  assert.deepEqual(course.provider, ORG);
  assert.deepEqual(course.hasCourseInstance, [{ "@type": "CourseInstance", courseMode: "Blended", courseWorkload: "2 mois" }]);
  assert.deepEqual(course.offers.map((offer) => [offer.category, offer.price, offer.priceCurrency, offer.priceSpecification.unitCode]), [["Présentiel", 490, "TND", "MON"], ["En ligne", 390, "TND", "MON"]]);
  assert.equal(courseNode({ siteUrl: SITE, url, name: "X", formation: { mode: "En ligne" } }).hasCourseInstance[0].courseMode, "Online");
  assert.equal(courseNode({ siteUrl: SITE, url, name: "X", formation: { mode: "Présentiel" } }).hasCourseInstance[0].courseMode, "Onsite");
  const bare = courseNode({ siteUrl: SITE, url, name: "X", formation: { price: { onsite: "Sur demande" } } });
  assert.equal(bare.offers, undefined);
  assert.equal(bare.image, undefined);
});

test("event: Tunis offset, status, attendance mode, virtual and physical locations", () => {
  const url = `${SITE}/events/1`;
  const base = { title: "Atelier", description: "D", startsAt: "2026-10-24T19:00:00.000Z", endsAt: "2026-10-24T21:00:00.000Z", status: "published" };
  const hybrid = eventNode({ siteUrl: SITE, url, event: { ...base, mode: "hybrid", location: "https://maps.app.goo.gl/R4JBunHzfqFemjNX9" }, image: `${SITE}/api/drive-thumbnail/x` });
  assert.equal(hybrid.startDate, "2026-10-24T20:00:00+01:00");
  assert.equal(hybrid.endDate, "2026-10-24T22:00:00+01:00");
  assert.equal(hybrid.eventStatus, "https://schema.org/EventScheduled");
  assert.equal(hybrid.eventAttendanceMode, "https://schema.org/MixedEventAttendanceMode");
  assert.deepEqual(hybrid.location[0], { "@type": "VirtualLocation", url });
  assert.equal(hybrid.location[1].name, "FIQR Coworking Space");
  assert.deepEqual(hybrid.organizer, ORG);
  assert.deepEqual(hybrid.image, [`${SITE}/api/drive-thumbnail/x`]);

  const online = eventNode({ siteUrl: SITE, url, event: { ...base, mode: "online", status: "cancelled", location: "Salle 1" } });
  assert.deepEqual(online.location, { "@type": "VirtualLocation", url });
  assert.equal(online.eventStatus, "https://schema.org/EventCancelled");
  assert.equal(online.eventAttendanceMode, "https://schema.org/OnlineEventAttendanceMode");

  const onsite = eventNode({ siteUrl: SITE, url, event: { ...base, mode: "onsite", endsAt: null, location: "Salle 1, Tunis" } });
  assert.deepEqual(onsite.location, { "@type": "Place", name: "Salle 1, Tunis" });
  assert.equal(onsite.eventAttendanceMode, "https://schema.org/OfflineEventAttendanceMode");
  assert.equal(JSON.parse(JSON.stringify(onsite)).endDate, undefined);
  assert.equal(onsite.offers, undefined);

  assert.deepEqual(eventPlace("https://www.google.com/maps/place/x"), { "@type": "Place", hasMap: "https://www.google.com/maps/place/x" });
  assert.equal(eventPlace("https://example.com/salle"), null);
  assert.equal(eventPlace(""), null);
});

test("blog posting: headline length, dates, organization as author and publisher", () => {
  const url = `${SITE}/blog/1`;
  const node = blogPostingNode({ siteUrl: SITE, url, description: "D", image: `${SITE}/img.png`, article: { title: "T ".repeat(100), category: "Éducation", publishedAt: "2026-11-10T00:00:00.000Z", updatedAt: "2026-11-11T08:00:00.000Z" } });
  assert.ok(node.headline.length <= HEADLINE_MAX);
  assert.equal(node.datePublished, "2026-11-10T00:00:00.000Z");
  assert.equal(node.dateModified, "2026-11-11T08:00:00.000Z");
  assert.deepEqual(node.author, ORG);
  assert.deepEqual(node.publisher, ORG);
  assert.deepEqual(node.mainEntityOfPage, { "@id": `${url}#webpage` });
  assert.equal(node.articleSection, "Éducation");
  assert.equal(blogPostingNode({ siteUrl: SITE, url, article: { title: "T", publishedAt: "2026-11-10T00:00:00.000Z" } }).dateModified, "2026-11-10T00:00:00.000Z");
});

test("student works: presentation or report, summary, technologies, domain, year, no person", () => {
  const url = `${SITE}/presentations-pfe/1`;
  const presentation = studentWorkNode({ siteUrl: SITE, url, work: { kind: "presentation", title: "P", summary: "S", technologies: ["React", "Node.js"], domain: "Web", year: 2026 } });
  assert.deepEqual(presentation, {
    "@type": "PresentationDigitalDocument", "@id": `${url}#document`, name: "P", url, inLanguage: "fr", publisher: ORG,
    description: "S", keywords: "React, Node.js", about: { "@type": "Thing", name: "Web" }, dateCreated: "2026",
  });
  const report = studentWorkNode({ siteUrl: SITE, url, work: { kind: "report", title: "R", year: null } });
  assert.equal(report["@type"], "Report");
  assert.equal(report.dateCreated, undefined);
  assert.equal(report.author, undefined);
});

test("graph removes undefined fields and empty nodes", () => {
  assert.deepEqual(graph([{ "@type": "Thing", name: undefined, url: "u" }, null, undefined]), {
    "@context": "https://schema.org",
    "@graph": [{ "@type": "Thing", url: "u" }],
  });
});
