/* Remplissage automatique d'un document étudiant (rapport de stage / PFE ou
   présentation) à partir du texte de son PDF. Fonctions pures : règles de
   repli sans IA, consigne envoyée à l'IA, lecture et nettoyage de sa réponse.
   Rien n'est inventé : un champ absent du texte reste vide. */

export const EXTRACTION_LIMITS = { pages: 14, pageChars: 8000, totalChars: 60000 };
const FIELD_MAX = { title: 200, university: 200, company: 200, domain: 120, summary: 2000 };

const clean = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
const cut = (value, max) => (value.length > max ? value.slice(0, max).replace(/\s+\S*$/, "").trim() : value);

// Espaces normalisés : plus aucune longue suite d'espaces (de tout type
// Unicode), ce qui garde linéaires les recherches de heuristicFields.
const normalizeSpaces = (text) => text
  .replace(/\u0000/g, "")
  .replace(/[^\S\n]+/g, " ")
  .replace(/ *\n\s*/g, (run) => (run.indexOf("\n") !== run.lastIndexOf("\n") ? "\n\n" : "\n"));

/** Texte reçu du navigateur : pages (chaînes) bornées en nombre et en taille.
    Chaque page reçoit une part équitable du total : les dernières pages
    (souvent le résumé) ne sont jamais écartées. */
export function sanitizePages(pages) {
  if (!Array.isArray(pages) || !pages.length || pages.some((page) => typeof page !== "string")) return null;
  const list = pages.slice(0, EXTRACTION_LIMITS.pages);
  const kept = [];
  let total = 0;
  list.forEach((page, index) => {
    const share = Math.floor((EXTRACTION_LIMITS.totalChars - total) / (list.length - index));
    const text = normalizeSpaces(page.slice(0, EXTRACTION_LIMITS.pageChars * 4)).slice(0, Math.min(EXTRACTION_LIMITS.pageChars, share));
    kept.push(text);
    total += text.length;
  });
  return kept.join("").trim() ? kept : null;
}

// Technologies reconnues sans IA (noms officiels), recherchées comme mots entiers.
const TECHNOLOGIES = [
  "Angular", "AngularJS", "React", "React Native", "Next.js", "Vue.js", "Nuxt", "Svelte", "Node.js", "Express", "NestJS",
  "Spring Boot", "Spring Security", "Spring Data JPA", "Spring Cloud", "Spring MVC", "Hibernate", "Java", "J2EE", "Jakarta EE",
  "Kotlin", "Swift", "Flutter", "Dart", "Ionic", "Laravel", "Symfony", "PHP", "Django", "Flask", "FastAPI", "Python",
  "C#", ".NET", "ASP.NET", "C++", "Golang", "Rust", "TypeScript", "JavaScript", "HTML", "CSS", "Sass", "Tailwind CSS",
  "Bootstrap", "Redux", "GraphQL", "REST API", "MySQL", "PostgreSQL", "MongoDB", "Oracle", "SQL Server", "SQLite", "Redis",
  "Elasticsearch", "Firebase", "Docker", "Kubernetes", "Jenkins", "GitLab CI", "GitHub Actions", "Git", "GitLab", "GitHub",
  "Ansible", "Terraform", "AWS", "Azure", "Google Cloud", "Linux", "Nginx", "Kafka", "RabbitMQ", "JWT", "OAuth", "Keycloak",
  "Swagger", "Postman", "JUnit", "Selenium", "Cypress", "SonarQube", "Jira", "Trello", "Scrum", "UML", "Power BI", "Tableau",
  "Talend", "SSIS", "Pentaho", "TensorFlow", "PyTorch", "Keras", "Scikit-learn", "Pandas", "NumPy", "OpenCV", "LangChain",
  "Arduino", "Raspberry Pi", "ESP32", "MQTT", "Figma", "Odoo", "SAP", "Unity", "Solidity", "Apache Spark", "Hadoop", "Airflow",
];
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const TECH_PATTERNS = TECHNOLOGIES.map((name) => [name, new RegExp(`(?<![\\w.#+-])${escapeRegex(name)}(?![\\w#+-])`, "gi")]);

// Pas de \b après une lettre accentuée (« Université ») : en JavaScript, « é »
// n'est pas une lettre de mot et la limite n'existerait pas.
const SCHOOL = /(?:\bUniversit[ée]|\bInstitut\b|[ÉE]cole\b|\bFacult[ée]|\b(?:ISI|ESPRIT|ENIT|ENSI|INSAT|ISET|ISSAT|ISAMM|ISIMM|ISITCOM|ESEN|ENIS|ENISo|FST|FSEG|IHEC|SUP['’]?COM|TEK-?UP|Polytech|IIT|ESSTHS|ISG)\b)/i;

/** Règles de repli (sans IA) appliquées au texte du rapport. */
export function heuristicFields(pages, { titleCandidate = "" } = {}) {
  const firstPage = pages[0] || "";
  const all = pages.join("\n");
  const fields = { title: "", reportType: "", university: "", year: null, company: "", domain: "", technologies: [], summary: "" };

  fields.title = cut(clean(titleCandidate), FIELD_MAX.title);

  if (/projet\s+de\s+fin\s+d['’\s]*[ée]tudes|\bPFE\b|m[ée]moire\s+de\s+fin/i.test(all)) fields.reportType = "pfe";
  else if (/rapport\s+de\s+stage|stage\s+(?:d['’]?[ée]t[ée]|de\s+perfectionnement|d['’]?initiation|ouvrier|technicien)/i.test(all)) fields.reportType = "stage";

  const years = [...all.matchAll(/\b(20\d{2})\s*[-/–]\s*(20\d{2})\b/g)].map((m) => Number(m[2]));
  const thisYear = new Date().getFullYear() + 1;
  const academic = years.find((year) => year >= 2000 && year <= thisYear);
  if (academic) fields.year = academic;
  else {
    const single = [...firstPage.matchAll(/\b(20\d{2})\b/g)].map((m) => Number(m[1])).filter((year) => year >= 2000 && year <= thisYear);
    if (single.length) fields.year = Math.max(...single);
  }

  const schoolLines = firstPage.split(/\r?\n/).map(clean).filter((line) => line.length >= 3 && line.length <= 160 && SCHOOL.test(line) && !/\b(?:r[ée]publique|minist[èe]re)\b/i.test(line));
  if (schoolLines.length) fields.university = cut([...new Set(schoolLines)].slice(0, 2).join(" - "), FIELD_MAX.university);

  // Entreprise : page de garde d'abord, mention « … d'accueil » avant la
  // tournure « réalisé au sein de », capture arrêtée aux mots de liaison.
  const HOST = /(?:entreprise|organisme|soci[ée]t[ée])\s+d['’]accueil\s*:?\s*([^\n,.;]{2,80})/i;
  const DONE = /(?:[Rr][ée]alis[ée]e?|[Ee]ffectu[ée]e?)\s+(?:au\s+sein\s+de|chez)\s*:?\s*(?:la\s+soci[ée]t[ée]\s+|l['’]entreprise\s+|l['’]organisme\s+)?([A-Z0-9][^\n,.;:()]{1,80}?)(?=\s+(?:pendant|durant|sous|pour|du|de\s+\d|en|afin|dans|entre|à)\b|[\n,.;:()]|$)/;
  const company = HOST.exec(firstPage) || DONE.exec(firstPage) || HOST.exec(all) || DONE.exec(all);
  if (company) fields.company = cut(clean(company[1]), FIELD_MAX.company);

  const counts = TECH_PATTERNS.map(([name, pattern]) => [name, (all.match(pattern) || []).length]).filter(([, count]) => count > 0);
  fields.technologies = counts.sort((a, b) => b[1] - a[1]).slice(0, 15).map(([name]) => name);

  fields.summary = summaryFromText(all);
  return fields;
}

// Résumé : texte qui suit un titre « Résumé ». Le dernier qui ressemble à
// un vrai paragraphe est retenu (la table des matières contient aussi
// « Résumé ….. 3 »). Recherches linéaires, sans retour arrière coûteux.
function summaryFromText(all) {
  let best = "";
  for (const heading of all.matchAll(/(?:^|\n)[^\S\n]*R[ée]sum[ée][^\S\n]*:?/gi)) {
    const start = heading.index + heading[0].length;
    const after = all.slice(start, start + 4000);
    const end = after.search(/\n[^\S\n]{0,5}(?:Mots[-\s]cl[ée]s|Abstract|Keywords|Summary)\b/i);
    const body = (end >= 0 ? after.slice(0, end) : after).replace(/[<>]/g, "");
    const lines = body.split("\n").map(clean).filter(Boolean);
    const tocLike = lines.filter((line) => /\.{4,}|\s\d{1,3}$/.test(line)).length > lines.length * 0.3;
    const text = clean(body);
    if (text.length >= 80 && !tocLike) best = cut(text, FIELD_MAX.summary);
  }
  return best;
}

/** Consigne envoyée à l'IA (réponse attendue : un objet JSON). */
export function buildExtractionMessages(pages, { kind = "report", titleCandidate = "" } = {}) {
  const document = kind === "presentation" ? "une présentation de soutenance (diapositives) de projet de fin d'études" : "un rapport de stage ou de projet de fin d'études (PFE)";
  const system = `Tu extrais des informations de ${document} d'un étudiant en Tunisie. Réponds UNIQUEMENT avec un objet JSON valide, sans texte autour ni balises Markdown, avec exactement ces clés :
{"title": string, "reportType": "pfe" | "stage" | "", "university": string, "year": number | null, "company": string, "domain": string, "technologies": string[], "summary": string}
Règles :
- N'invente rien. Si une information n'apparaît pas dans le texte, mets "" (null pour year, [] pour technologies).
- title : le titre exact du projet tel qu'il figure sur la page de garde, sans « Rapport de stage », sans le nom de l'étudiant ni de l'établissement.
- reportType : "pfe" pour un projet de fin d'études, "stage" pour un autre stage.
- university : l'établissement et l'université tels qu'écrits (ex. « Institut Supérieur d'Informatique - Université de Tunis El Manar »).
- year : l'année de fin de l'année universitaire (pour « 2021-2022 », 2022).
- company : l'entreprise ou l'organisme d'accueil.
- domain : 2 à 5 mots en français (ex. « Développement Web / E-learning »).
- technologies : langages, frameworks, bases de données, outils et méthodes cités dans le texte, au plus 15, avec leur nom officiel.
- summary : 4 à 8 phrases en français, au plus 1500 caractères, fidèles au contenu, en texte brut ; reprends le résumé du document s'il existe.`;
  const hint = titleCandidate ? `Texte en plus grands caractères sur la première page : « ${clean(titleCandidate).slice(0, 300)} »\n\n` : "";
  const body = pages.map((page, index) => `--- Extrait ${index + 1} ---\n${page}`).join("\n\n");
  return [{ role: "system", content: system }, { role: "user", content: `${hint}Texte extrait du PDF :\n${body}` }];
}

/** Premier objet JSON d'une réponse texte (tolère du texte ou ```json autour). */
export function parseJsonObject(text) {
  const raw = String(text ?? "");
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(raw.slice(start, end + 1)); } catch { return null; }
}

/** Valeurs proposées (IA) ramenées aux règles du formulaire ; inconnu → vide. */
export function normalizeFields(input) {
  const source = input && typeof input === "object" ? input : {};
  const text = (key) => cut(clean(source[key]), FIELD_MAX[key]);
  // Dernière année écrite : « 2023-2024 » → 2024 (fin de l'année universitaire).
  const year = Number(String(source.year ?? "").match(/(20\d{2})(?!.*20\d{2})/)?.[1]);
  const technologies = Array.isArray(source.technologies)
    ? [...new Map(source.technologies.map((item) => clean(item)).filter((item) => item && item.length <= 60).map((item) => [item.toLowerCase(), item])).values()].slice(0, 20)
    : [];
  return {
    title: text("title"),
    reportType: ["pfe", "stage"].includes(source.reportType) ? source.reportType : "",
    university: text("university"),
    year: Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : null,
    company: text("company"),
    domain: text("domain"),
    technologies,
    summary: cut(String(source.summary ?? "").replace(/[<>]/g, "").replace(/[ \t]+/g, " ").trim(), FIELD_MAX.summary),
  };
}

/** Réponse de l'IA d'abord, règles de repli pour ce qu'elle n'a pas trouvé. */
export function mergeFields(primary, fallback) {
  const merged = {};
  for (const key of Object.keys(fallback)) {
    const value = primary?.[key];
    const empty = value === null || value === undefined || value === "" || (Array.isArray(value) && !value.length);
    merged[key] = empty ? fallback[key] : value;
  }
  return merged;
}
