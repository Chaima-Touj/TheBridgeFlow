import test from "node:test";
import assert from "node:assert/strict";
import {
  canonicalOfferDomains,
  getAvailableOfferDomains,
  getFormationDomains,
  getOfferDomainAliases,
} from "./offerDomains.js";

test("legacy web and mobile labels map to the real training domains", () => {
  assert.deepEqual(canonicalOfferDomains("WEB & MOBILE DEVELOPMENT"), ["Développement Mobile", "Développement Web"]);
  assert.deepEqual(canonicalOfferDomains("Mobile"), ["Développement Mobile"]);
  assert.deepEqual(canonicalOfferDomains("Marketing Digital"), ["Marketing Digital"]);
  assert.deepEqual(canonicalOfferDomains("Data Science"), []);
});

test("filter options include every domain represented by a current formation", () => {
  const formations = [
    { slug: "ai", title: "Artificial Intelligence (IA Chatbot)" },
    { slug: "mobile-flutter", title: "Mobile Development (Flutter)" },
    { slug: "devops", title: "DevOps" },
    { slug: "fullstack-spring-angular", title: "Full Stack Development (Spring Boot + Angular)" },
    { slug: "digital-marketing", title: "Marketing Digital" },
    { slug: "bi", title: "Business Intelligence (BI)" },
    { slug: "iot", title: "Internet of Things (IoT)" },
  ];
  assert.deepEqual(
    getAvailableOfferDomains(formations),
    [
      "Artificial Intelligence",
      "Business Intelligence",
      "Cloud, DevOps & Cybersecurity",
      "Développement Mobile",
      "Développement Web",
      "Internet of Things",
      "Marketing Digital",
    ]
  );
});

test("training domains are inferred from the actual formation slug and title", () => {
  assert.deepEqual(getFormationDomains({ slug: "cyber-security", title: "Cyber Security" }), ["Cloud, DevOps & Cybersecurity"]);
  assert.deepEqual(getFormationDomains({ slug: "marketing-digital", title: "Marketing Digital" }), ["Marketing Digital"]);
  assert.deepEqual(getFormationDomains({ slug: "unrelated", title: "Data Science" }), []);
});

test("separate web and mobile filters both include legacy combined labels", () => {
  assert.deepEqual(getOfferDomainAliases("Développement Web"), [
    "Développement Web",
    "Web Development",
    "Développement Web et Mobile",
    "Web & Mobile Development",
    "WEB & MOBILE DEVELOPMENT",
    "Web and Mobile Development",
    "Backend",
    "MERN Stack Development",
    "Full Stack Development",
  ]);
  assert.deepEqual(getOfferDomainAliases("Développement Mobile"), [
    "Développement Mobile",
    "Mobile Development",
    "Mobile",
    "Flutter Development",
    "Web & Mobile Development",
    "WEB & MOBILE DEVELOPMENT",
    "Web and Mobile Development",
  ]);
});
