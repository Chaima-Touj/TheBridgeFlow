const DOMAIN_GROUPS = Object.freeze([
  {
    label: "Artificial Intelligence",
    aliases: ["Artificial Intelligence", "Artificial Intelligence (AI)", "IA", "AI"],
    formationPattern: /(^|[\s-])ai($|[\s-])|artificial intelligence/i,
  },
  {
    label: "Business Intelligence",
    aliases: ["Business Intelligence", "Business Intelligence (BI)", "BI"],
    formationPattern: /business intelligence|(^|[\s-])bi($|[\s-])/i,
  },
  {
    label: "Cloud, DevOps & Cybersecurity",
    aliases: [
      "Cloud, DevOps & Cybersecurity", "Cloud DevOps Cybersecurity", "Cloud & DevOps",
      "DevOps", "Cyber Security", "Cybersecurity",
    ],
    formationPattern: /devops|cyber.?security/i,
  },
  {
    label: "Développement Mobile",
    aliases: [
      "Développement Mobile", "Mobile Development", "Mobile", "Flutter Development",
      "Web & Mobile Development", "WEB & MOBILE DEVELOPMENT", "Web and Mobile Development",
    ],
    formationPattern: /mobile|flutter/i,
  },
  {
    label: "Développement Web",
    aliases: [
      "Développement Web", "Web Development", "Développement Web et Mobile",
      "Web & Mobile Development", "WEB & MOBILE DEVELOPMENT", "Web and Mobile Development",
      "Backend", "MERN Stack Development", "Full Stack Development",
    ],
    formationPattern: /web|mern|full.?stack|backend|angular|react/i,
  },
  {
    label: "Internet of Things",
    aliases: ["Internet of Things", "IoT"],
    formationPattern: /internet of things|(^|[\s-])iot($|[\s-])/i,
  },
  {
    label: "Marketing Digital",
    aliases: ["Marketing Digital", "Digital Marketing"],
    formationPattern: /marketing digital|digital marketing/i,
  },
]);

function normalizeDomain(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

const GROUPS_BY_ALIAS = new Map();
for (const group of DOMAIN_GROUPS) {
  for (const alias of [group.label, ...group.aliases]) {
    const key = normalizeDomain(alias);
    const groups = GROUPS_BY_ALIAS.get(key) || [];
    if (!groups.includes(group)) groups.push(group);
    GROUPS_BY_ALIAS.set(key, groups);
  }
}

export function canonicalOfferDomains(value) {
  return (GROUPS_BY_ALIAS.get(normalizeDomain(value)) || []).map((group) => group.label);
}

export function getFormationDomains(formation) {
  const source = `${formation?.slug || ""} ${formation?.title || ""}`;
  return DOMAIN_GROUPS
    .filter((group) => group.formationPattern.test(source))
    .map((group) => group.label);
}

export function getAvailableOfferDomains(formations) {
  const courseDomains = new Set((formations || []).flatMap(getFormationDomains));
  return DOMAIN_GROUPS.filter((group) => courseDomains.has(group.label)).map((group) => group.label);
}

export function getOfferDomainAliases(value) {
  const matchingGroups = GROUPS_BY_ALIAS.get(normalizeDomain(value)) || [];
  const selectedGroups = matchingGroups.filter((group) => group.label === value);
  const groups = selectedGroups.length ? selectedGroups : matchingGroups;
  return [...new Set(groups.flatMap((group) => [group.label, ...group.aliases]))];
}
