import test from "node:test";
import assert from "node:assert/strict";
import { buildLlmsTxt, mdLinkText, mdLine, mdUrl } from "../utils/llmsTxt.js";

const SITE = "https://9antra.tn";
const data = {
  siteUrl: SITE,
  formations: [{
    _id: "1", slug: "ai", title: "Artificial Intelligence (IA Chatbot)", description: "Créez des **chatbots**.",
    duration: "2 mois", mode: "Hybride", level: "Débutant", certificate: true, technologies: ["python", "openai", "inconnu"],
    price: { onsite: "490 DT/Mois", online: "390 DT/Mois", recordings: "150 DT/Mois" },
    weeks: [{ week: 2, phase: "IA", content: "RAG" }, { week: 1, phase: "IA", content: "Python", videoTitle: "Intro" }],
    supervision: [{ week: 1, phase: "", content: "Revue de code" }],
  }],
  offerTotal: 216,
  events: [{ _id: "6abea2adf618c2e5bab05404", title: "Atelier [Cyber]", startsAt: new Date("2026-10-24T19:00:00Z"), timezone: "Africa/Tunis", mode: "hybrid", category: "Cybersecurity" }],
  news: Array.from({ length: 12 }, (_, i) => ({ _id: `6af3784f9e5850f021cb07${String(i).padStart(2, "0")}`, title: `Article ${i}`, excerpt: `Extrait ${i}.`, category: "Éducation", publishedAt: new Date("2026-11-10T00:00:00Z") })),
  studentWorks: [
    { _id: "6a9b0401a6004008b020cf5c", kind: "presentation", title: "Plateforme (v2)", university: "ESPRIT", year: 2026, domain: "Web", technologies: ["React"], summary: "Résumé." },
    { _id: "6a9b0401a6004008b020cf5d", kind: "report", title: "Rapport", summary: "" },
  ],
};

test("markdown helpers escape link text and URLs", () => {
  assert.equal(mdLine("a\n\n**b** [c](d)"), "a b c");
  assert.equal(mdLinkText("Atelier [Cyber]"), "Atelier \\[Cyber\\]");
  assert.equal(mdUrl("https://x.y/a b(c)"), "https://x.y/a%20b%28c%29");
});

test("llms.txt follows llmstxt.org: H1, summary, H2 link lists, real data only", () => {
  const text = buildLlmsTxt(data);
  const lines = text.split("\n");
  assert.equal(lines[0], "# 9antra.tn");
  assert.equal(lines[2], "> 9antra.tn accompagne les étudiants et jeunes professionnels grâce à des formations, des offres de stage et de PFE, ainsi qu’un suivi personnalisé des projets de fin d’études.");
  assert.equal(text.match(/^# /gm).length, 1);
  assert.ok(text.endsWith("\n") && !text.includes("\n\n\n"));
  // Toutes les listes de liens : « - [Nom](https://…) » ou « - [Nom](https://…): note ».
  for (const line of lines.filter((value) => value.startsWith("- ["))) {
    assert.match(line, /^- \[(?:[^\]\\]|\\.)+\]\((?:https:\/\/|mailto:|tel:)[^\s()]+\)(?:: .+)?$/, line);
  }
  for (const heading of ["## Programmes", "## Formations", "## Nos offres de stage", "## Événements — À venir", "## Nos Dernières Actualités", "## Présentations PFE de nos étudiants", "## Rapports de stage et de PFE", "## Contact", "## Pages utiles", "## Optional"]) {
    assert.ok(lines.includes(heading), heading);
  }
  assert.ok(text.includes("- [Artificial Intelligence (AI Chatbot / Système de recommandation)](https://9antra.tn/formations/ai): Créez des chatbots. — Durée : 2 mois — Format : Hybride — Présentiel : 490 DT/Mois ; En ligne : 390 DT/Mois ; Enregistrements : 150 DT/Mois"));
  assert.ok(text.includes("- [Nos offres de stage](https://9antra.tn/offers): 216 offres disponibles — "));
  assert.ok(text.includes("- [Atelier \\[Cyber\\]](https://9antra.tn/events/6abea2adf618c2e5bab05404): samedi 24 octobre 2026, 20:00 — Hybride — Cybersecurity"));
  assert.ok(text.includes("(https://9antra.tn/presentations-pfe/6a9b0401a6004008b020cf5c): ESPRIT · 2026 — Web — React — Résumé."));
  assert.ok(text.includes("(https://9antra.tn/rapports-stage-pfe/6a9b0401a6004008b020cf5d)"));
  assert.ok(text.includes("En ligne : 390 DT/Mois (Pack de 2 mois : 780 DT/2 mois) ; Présentiel : 490 DT/Mois (Pack de 2 mois : 980 DT/2 mois) ; Enregistrements : 150 DT/Mois (Pack de 2 mois : 300 DT/2 mois)."));
  assert.ok(text.includes("+216 58 840 064") && text.includes("contact@9antra.tn"));
  for (const place of ["FIQR Coworking Space — 24 Rue Mendes France, Ariana 2036", "Lac 1, Tunis — Level 1", "Sahloul, Sousse — Rockets"]) assert.ok(text.includes(place), place);
  // Les 10 actualités les plus récentes seulement.
  assert.ok(text.includes("Article 9") && !text.includes("Article 10"));
  assert.ok(text.includes("- [llms-full.txt](https://9antra.tn/llms-full.txt)"));
  assert.doesNotMatch(text, /TheBridgeFlow|BeeCoders|Qantra|\*\*/);
  // Sans textes complets.
  assert.doesNotMatch(text, /Programme complet|Comment créer un compte/);
});

test("llms-full.txt adds the full public texts", () => {
  const text = buildLlmsTxt({ ...data, full: true });
  assert.ok(text.startsWith("# 9antra.tn\n\n> "));
  for (const expected of [
    "## Votre partenaire pour construire votre parcours professionnel",
    "## Pack PFE", "### Ton projet de fin d’études mérite un vrai accompagnement.",
    "## Summer Camp", "## Nos formations",
    "### [Artificial Intelligence (AI Chatbot / Système de recommandation)](https://9antra.tn/formations/ai)",
    "- Technologies couvertes : Python, OpenAI",
    "#### Programme complet", "- IA — Sem. 1 : Intro — Python", "- IA — Sem. 2 : RAG", "#### Encadrement", "- Sem. 1 : Revue de code",
    "## Des formules simples et transparentes", "### Présentiel — 490 DT/Mois (Le plus populaire)",
    "Tarif mensuel : 490 DT/Mois (Tarif standard : 600 DT/Mois) — Économisez 110 DT par mois",
    "Pack de 2 mois : 980 DT/2 mois (Tarif standard : 1200 DT/2 mois) — Économisez 220 DT au total",
    "- Espaces de travail : Technopole El Ghazela (Ariana), Lac 1 (Tunis) et Sahloul (Sousse)",
    "## Centre d'aide", "### Comment créer un compte sur 9antra.tn ?",
    "## Guides & tutoriels", "1. Cliquez sur « Commencer maintenant » depuis la page d'accueil",
    "### [Article 0](https://9antra.tn/blog/6af3784f9e5850f021cb0700)", "Extrait 0.",
  ]) {
    assert.ok(text.includes(expected), expected);
  }
  assert.doesNotMatch(text, /## Optional/);
  assert.doesNotMatch(text, /TheBridgeFlow|BeeCoders|Qantra/);
});

test("empty data still gives a valid file", () => {
  const text = buildLlmsTxt({ siteUrl: SITE });
  assert.match(text, /^# 9antra\.tn\n\n> /);
  assert.ok(text.includes("- [Événements](https://9antra.tn/events): Aucun événement dans cette période."));
  assert.doesNotMatch(text, /## Formations\n/);
  assert.doesNotMatch(text, /offres disponibles/);
});
