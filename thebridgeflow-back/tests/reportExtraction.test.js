import test from "node:test";
import assert from "node:assert/strict";
import { buildExtractionMessages, heuristicFields, mergeFields, normalizeFields, parseJsonObject, sanitizePages } from "../utils/reportExtraction.js";
import { aiExcerpt, extractReportFields } from "../services/reportExtraction.service.js";

// Texte de test inspiré d'une page de garde de PFE (données fictives, tests uniquement).
const COVER = `République Tunisienne
Ministère de l'Enseignement Supérieur et de la Recherche Scientifique
Université de Test
Institut Supérieur d'Informatique de Test
Rapport de Projet de Fin d'Études
Présenté en vue de l'obtention du Diplôme National d'Ingénieur
Plateforme de gestion des stages
Réalisé au sein de la société Exemple Soft
Année universitaire 2021-2022`;
const BODY = `Chapitre 3 : Réalisation
Le front-end utilise Angular et le back-end Spring Boot avec Spring Security et JWT.
Les données sont stockées dans MySQL. Angular communique via une REST API documentée avec Swagger.
Le suivi s'est fait avec Jira selon Scrum.`;
const RESUME = `Résumé
Ce projet consiste à concevoir une plateforme de gestion des stages pour les étudiants et les entreprises, avec un suivi des candidatures et des tableaux de bord.
Mots-clés : Angular, Spring Boot`;

test("rules: type, year, school, company, technologies and summary from the text", () => {
  const fields = heuristicFields([COVER, BODY, RESUME], { titleCandidate: "  Plateforme de gestion   des stages " });
  assert.equal(fields.title, "Plateforme de gestion des stages");
  assert.equal(fields.reportType, "pfe");
  assert.equal(fields.year, 2022);
  assert.equal(fields.university, "Université de Test - Institut Supérieur d'Informatique de Test");
  assert.equal(fields.company, "Exemple Soft");
  assert.deepEqual(fields.technologies.slice(0, 2), ["Angular", "Spring Boot"]);
  for (const tech of ["Spring Security", "JWT", "MySQL", "REST API", "Swagger", "Jira", "Scrum"]) assert.ok(fields.technologies.includes(tech), tech);
  assert.match(fields.summary, /^Ce projet consiste à concevoir une plateforme/);
  assert.doesNotMatch(fields.summary, /Mots-clés/);
});

test("rules leave fields empty when the information is absent (nothing invented)", () => {
  const fields = heuristicFields(["Bonjour\nUn texte sans rien de reconnaissable."]);
  assert.deepEqual(fields, { title: "", reportType: "", university: "", year: null, company: "", domain: "", technologies: [], summary: "" });
});

test("the PDF text is bounded and must contain something", () => {
  assert.equal(sanitizePages("texte"), null);
  assert.equal(sanitizePages([]), null);
  assert.equal(sanitizePages(["   "]), null);
  assert.equal(sanitizePages([1, 2]), null);
  const pages = sanitizePages(Array.from({ length: 30 }, () => "x".repeat(10000)));
  assert.ok(pages.length <= 14 && pages.every((page) => page.length <= 8000));
  assert.ok(pages.join("").length <= 60000);
});

test("AI answers are parsed even with text around, and cleaned", () => {
  assert.deepEqual(parseJsonObject('Voici :\n```json\n{"title":"T"}\n```'), { title: "T" });
  assert.equal(parseJsonObject("pas de JSON"), null);
  const fields = normalizeFields({ title: "  Titre  ", reportType: "autre", year: "2021", technologies: ["React", "react", "", "x".repeat(70)], summary: "<b>Texte</b>", company: 42 });
  assert.equal(fields.title, "Titre");
  assert.equal(fields.reportType, "");
  assert.equal(fields.year, 2021);
  assert.deepEqual(fields.technologies, ["react"]);
  assert.equal(fields.summary, "bTexte/b");
  assert.equal(fields.company, "42");
  assert.equal(normalizeFields({ year: 1890 }).year, null);
});

test("AI first, rules for what it did not find", () => {
  const merged = mergeFields({ title: "IA", company: "", technologies: [], year: null }, { title: "R", company: "Soc", technologies: ["Git"], year: 2022, domain: "" });
  assert.deepEqual(merged, { title: "IA", company: "Soc", technologies: ["Git"], year: 2022, domain: "" });
});

test("the AI prompt forbids inventing and carries the PDF text", () => {
  const [system, user] = buildExtractionMessages(["Page un", "Page deux"], { titleCandidate: "Grand titre" });
  assert.match(system.content, /N'invente rien/);
  assert.match(user.content, /Grand titre/);
  assert.match(user.content, /Extrait 2 ---\nPage deux/);
});

test("service: uses the AI when it answers, falls back to rules otherwise", async () => {
  const ai = { chat: async () => ({ text: JSON.stringify({ title: "Titre IA", reportType: "pfe", university: "", year: 2022, company: "Exemple Soft", domain: "Développement Web", technologies: ["Angular"], summary: "Résumé." }) }) };
  const withAi = await extractReportFields([COVER, BODY, RESUME], { ai, aiEnabled: true });
  assert.equal(withAi.source, "ai");
  assert.equal(withAi.fields.title, "Titre IA");
  assert.equal(withAi.fields.university, "Université de Test - Institut Supérieur d'Informatique de Test", "empty AI field completed by the rules");
  const broken = await extractReportFields([COVER], { ai: { chat: async () => ({ text: "désolé" }) }, aiEnabled: true });
  assert.equal(broken.source, "rules");
  assert.equal(broken.fields.year, 2022);
  const failing = await extractReportFields([COVER], { ai: { chat: async () => { throw new Error("429"); } }, aiEnabled: true });
  assert.equal(failing.source, "rules");
  const disabled = await extractReportFields([COVER], { aiEnabled: false });
  assert.equal(disabled.source, "rules");
});

test("review: hostile whitespace cannot freeze the server (linear time)", () => {
  for (const space of [" ", " ", "\r", "　", "\n"]) {
    const pages = sanitizePages(["Résumé" + space.repeat(4000) + "a".repeat(5000), "Résumé:" + space.repeat(3000)]);
    const started = performance.now();
    heuristicFields(pages);
    assert.ok(performance.now() - started < 300, `whitespace U+${space.codePointAt(0).toString(16)}`);
  }
});

test("review: summary keeps no < or > (accepted by the draft rules) and skips the table of contents", () => {
  const toc = "Table des matières\nRésumé ........................ 3\nIntroduction générale ............ 4\nChapitre 1 ............ 7";
  const page = "Résumé\n" + "Temps de réponse < 200 ms, List<String> et a -> b pour la plateforme. ".repeat(3) + "\nMots-clés : Java";
  const fields = heuristicFields(sanitizePages([toc, page]));
  assert.doesNotMatch(fields.summary, /[<>]/);
  assert.match(fields.summary, /^Temps de réponse/);
});

test("review: the last pages (résumé) are never dropped by the size limit", () => {
  const pages = sanitizePages([...Array.from({ length: 11 }, () => "x".repeat(8000)), "Résumé final"]);
  assert.equal(pages.length, 12);
  assert.equal(pages.at(-1), "Résumé final");
  assert.ok(pages.join("").length <= 60000);
});

test("review: company from the cover label first, without the rest of the sentence", () => {
  const cover = "Université de Test\nOrganisme d'accueil : Exemple Soft\nAnnée universitaire 2022-2023";
  const body = "Le module a été réalisé au sein de notre équipe interne pendant trois mois.";
  assert.equal(heuristicFields([cover, body]).company, "Exemple Soft");
  assert.equal(heuristicFields(["Stage réalisé au sein de la société Exemple Soft pendant quatre mois."]).company, "Exemple Soft");
});

test("review: AI academic years give the end year", () => {
  assert.equal(normalizeFields({ year: "2023-2024" }).year, 2024);
  assert.equal(normalizeFields({ year: "2023/2024" }).year, 2024);
  assert.equal(normalizeFields({ year: 2024 }).year, 2024);
  assert.equal(normalizeFields({ year: "" }).year, null);
});

test("review: the AI only receives a bounded excerpt (Groq limits)", () => {
  const pages = Array.from({ length: 12 }, (_, i) => `page ${i} `.repeat(1000));
  const excerpt = aiExcerpt(pages);
  assert.ok(excerpt.join("").length <= 14000);
  assert.ok(excerpt[0].startsWith("page 0"), "cover kept first");
  assert.ok(excerpt.at(-1).startsWith("page 11"), "last page (résumé) kept");
});
